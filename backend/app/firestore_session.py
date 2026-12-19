"""Stores the app's records in Cloud Firestore.

The routes and services use a small part of the SQLAlchemy ``Session`` interface
(query / filter / order_by / limit / add / delete / commit). ``FirestoreSession``
provides exactly that part on top of Firestore. The classes in ``app.models``
only describe the fields; each table name is a Firestore collection.

Only one equality filter (owner, e-mail or id) is sent to Firestore. Other
filters and sorting are applied here, so no composite indexes have to be created.
"""
import hashlib
import secrets
from datetime import date, datetime, timezone

from sqlalchemy import Date
from sqlalchemy.exc import IntegrityError
from sqlalchemy.sql import elements, operators

_PUSHDOWN_FIELDS = ("user_id", "email", "id")


def _columns(model):
    return model.__table__.columns


def _document_key(obj) -> str:
    """Document name. Where a value must be unique, the name is derived from it."""
    table = obj.__tablename__
    if table == "users":
        return hashlib.sha256(obj.email.encode()).hexdigest()
    if table == "ai_usage":
        return f"{obj.user_id}_{obj.usage_date.isoformat()}_{obj.kind}"
    return str(obj.id)


def _encode(value):
    """Python value -> Firestore value."""
    if isinstance(value, datetime):
        # The app works in naive UTC; Firestore wants an explicit time zone.
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)
    if isinstance(value, date):
        return value.isoformat()
    return value


def _decode(column, value):
    """Firestore value -> Python value."""
    if isinstance(value, datetime):
        if value.tzinfo is not None:
            value = value.astimezone(timezone.utc)
        return datetime(value.year, value.month, value.day, value.hour,
                        value.minute, value.second, value.microsecond)
    if value is not None and isinstance(column.type, Date):
        return date.fromisoformat(value)
    return value


def _values(obj) -> dict:
    return {c.key: _encode(getattr(obj, c.key)) for c in _columns(type(obj))}


def _from_data(model, data: dict):
    return model(**{c.key: _decode(c, data.get(c.key)) for c in _columns(model)})


def _literal(expr):
    if isinstance(expr, elements.True_):
        return True
    if isinstance(expr, elements.False_):
        return False
    if isinstance(expr, elements.Null):
        return None
    return expr.value


def _matches(obj, criterion) -> bool:
    actual = getattr(obj, criterion.left.key)
    expected = _literal(criterion.right)
    op = criterion.operator
    if op in (operators.eq, operators.is_):
        return actual == expected
    if actual is None or expected is None:
        return False
    if isinstance(actual, datetime) and expected.tzinfo is not None:
        expected = expected.astimezone(timezone.utc).replace(tzinfo=None)
    return op(actual, expected)


def run_atomic(client, ref, change) -> bool:
    """Read one document and update it in a single Firestore transaction."""
    from google.cloud import firestore

    @firestore.transactional
    def apply(transaction):
        snapshot = ref.get(transaction=transaction)
        if not snapshot.exists:
            return False
        updates = change(snapshot.to_dict())
        if updates is None:
            return False
        transaction.update(ref, updates)
        return True

    return apply(client.transaction())


class FirestoreQuery:
    def __init__(self, session, model):
        self.session = session
        self.model = model
        self.criteria = []
        self.ordering = []
        self.max_results = None

    def filter(self, *criteria):
        self.criteria.extend(criteria)
        return self

    def order_by(self, *ordering):
        self.ordering.extend(ordering)
        return self

    def limit(self, count):
        self.max_results = count
        return self

    def _candidates(self):
        """Stored documents that may match. Each (collection, owner) is read from
        Firestore once per request, so repeated queries are free (see FirestoreSession)."""
        from google.cloud.firestore_v1.base_query import FieldFilter

        table = self.model.__tablename__
        field = value = None
        for name in _PUSHDOWN_FIELDS:
            for c in self.criteria:
                if c.left.key == name and c.operator is operators.eq:
                    field, value = name, _literal(c.right)
                    break
            if field:
                break

        key = (table, field, value)
        if key not in self.session._reads:
            ref = self.session.client.collection(table)
            stream = ref.where(filter=FieldFilter(field, "==", value)).stream() if field else ref.stream()
            self.session._reads[key] = [snapshot.to_dict() for snapshot in stream]
        return self.session._reads[key]

    def all(self):
        found = []
        for data in self._candidates():
            obj = _from_data(self.model, data)
            if all(_matches(obj, c) for c in self.criteria):
                found.append(self.session._track(obj))
        # Sort by the last key first so earlier keys take priority.
        for item in reversed(self.ordering):
            key = item.element.key
            found.sort(
                key=lambda o: (getattr(o, key) is not None, getattr(o, key)),
                reverse=item.modifier is operators.desc_op,
            )
        return found if self.max_results is None else found[: self.max_results]

    def first(self):
        results = self.all()
        return results[0] if results else None

    def __iter__(self):
        return iter(self.all())

    def delete(self, **_):
        matched = self.all()
        for obj in matched:
            self.session._ref(obj).delete()
            self.session._forget(obj)
        self.session._reads.clear()
        return len(matched)

    def update(self, changes, **_):
        """Atomic update, used for the AI usage counters (count + 1, count - 1)."""
        updated = 0
        for obj in self.all():
            def change(data):
                current = _from_data(self.model, data)
                if not all(_matches(current, c) for c in self.criteria):
                    return None
                result = {}
                for column, expression in changes.items():
                    value = expression.operator(
                        getattr(current, expression.left.key), _literal(expression.right)
                    )
                    result[column.key] = _encode(value)
                return result

            if run_atomic(self.session.client, self.session._ref(obj), change):
                updated += 1
            self.session._forget(obj)
        self.session._reads.clear()
        return updated


class FirestoreSession:
    def __init__(self, client):
        self.client = client
        self._new = []
        self._loaded = {}  # (collection, key) -> (object, values as last saved)
        self._reads = {}   # (collection, field, value) -> documents already read this request

    def query(self, model):
        return FirestoreQuery(self, model)

    def _ref(self, obj):
        return self.client.collection(obj.__tablename__).document(_document_key(obj))

    def _track(self, obj):
        identity = (obj.__tablename__, _document_key(obj))
        if identity not in self._loaded:
            self._loaded[identity] = (obj, _values(obj))
        return self._loaded[identity][0]

    def _forget(self, obj):
        self._loaded.pop((obj.__tablename__, _document_key(obj)), None)

    def add(self, obj):
        self._new.append(obj)

    def _invalidate(self, table):
        """Forget cached reads of one collection after it was written to."""
        for key in [k for k in self._reads if k[0] == table]:
            del self._reads[key]

    def commit(self):
        pending, self._new = self._new, []
        for obj in pending:
            self._invalidate(obj.__tablename__)
        for obj in pending:
            for column in _columns(type(obj)):
                default = column.default
                if getattr(obj, column.key) is None and default is not None:
                    value = default.arg(None) if default.is_callable else default.arg
                    setattr(obj, column.key, value)
            if obj.id is None:
                obj.id = secrets.randbits(52) + 1  # stays exact in JavaScript
            self._create(obj)
            self._track(obj)

        for identity, (obj, saved) in list(self._loaded.items()):
            current = _values(obj)
            if current == saved:
                continue
            if "updated_at" in current:
                obj.updated_at = datetime.utcnow()
                current = _values(obj)
            self._ref(obj).set(current)
            self._loaded[identity] = (obj, current)
            self._invalidate(obj.__tablename__)

    def _create(self, obj):
        from google.api_core.exceptions import AlreadyExists

        try:
            self._ref(obj).create(_values(obj))
        except AlreadyExists as err:
            raise IntegrityError("create", None, err)

    def delete(self, obj):
        # Deleting a user also deletes everything that belongs to them.
        if obj.__tablename__ == "users":
            for table in obj.metadata.tables.values():
                owner = table.columns.get("user_id")
                if owner is None or not owner.foreign_keys:
                    continue
                from google.cloud.firestore_v1.base_query import FieldFilter

                owned = self.client.collection(table.name).where(
                    filter=FieldFilter("user_id", "==", obj.id)
                )
                for snapshot in owned.stream():
                    snapshot.reference.delete()
        self._ref(obj).delete()
        self._forget(obj)
        self._reads.clear()

    def refresh(self, obj):
        """Objects already hold what was written."""

    def rollback(self):
        self._new = []

    def close(self):
        self._new = []
        self._loaded = {}
        self._reads = {}
