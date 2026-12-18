import React, { useState, useRef, useEffect } from 'react';
import { useWellness } from '../../context/WellnessContext';
import { FOOD_PRESETS } from '../../types/data';
import { api } from '../../services/api';
import DisclaimerBanner from '../common/DisclaimerBanner';
import {
  Camera,
  Upload,
  Sparkles,
  CheckCircle2,
  RefreshCw,
  Info,
  Flame,
  Dna,
  Wheat,
  Droplet,
  Save,
  ScanLine,
  X
} from 'lucide-react';

// Phones take 4-12 MB photos. The server only needs a small one, so shrink it here:
// faster upload, cheaper analysis, and it stays under the model's 5 MB image limit.
const shrinkImage = (file, maxSide = 1280, quality = 0.85) =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob(
        (blob) => resolve(blob ? new File([blob], 'meal.jpg', { type: 'image/jpeg' }) : file),
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });

export default function SnapFoodView() {
  const { addFoodLog, setActiveView, showToast, authMode } = useWellness();

  // The meal being logged. Stays null until the user picks a photo or a common meal,
  // so nothing is ever saved to the diary that the user did not choose.
  const [meal, setMeal] = useState(null);
  const [customImage, setCustomImage] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [savedToDiary, setSavedToDiary] = useState(false);
  const [notice, setNotice] = useState('');
  // null = unknown (demo mode / not loaded yet); otherwise what the server says about AI estimates
  const [aiStatus, setAiStatus] = useState(null);

  const fileInputRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState(null);

  const refreshAiStatus = () => {
    if (authMode !== 'backend') return;
    api.food.analyzeStatus().then(setAiStatus).catch(() => setAiStatus(null));
  };

  useEffect(refreshAiStatus, [authMode]);

  const toNumber = (v) => Math.max(0, Number(v) || 0);
  const updateMeal = (patch) => {
    setMeal((prev) => ({ ...prev, ...patch }));
    setSavedToDiary(false);
  };

  const loadPreset = (preset) => {
    setMeal({ ...preset });
    setCustomImage(null);
    setSavedToDiary(false);
    setNotice('Typical values for this kind of meal - adjust them to match what you actually ate.');
  };

  const analyzeImage = async (previewUrl, file) => {
    setCustomImage(previewUrl);
    setMeal(null); // never show the previous meal's values next to the new photo
    setSavedToDiary(false);
    setIsAnalyzing(true);
    setNotice('');

    const blank = {
      id: `custom-${Date.now()}`,
      name: '',
      category: 'Balanced Meal',
      image: previewUrl,
      detectedItems: [],
      calories: '',
      protein: '',
      carbs: '',
      fat: '',
      fiber: '',
      suggestion: ''
    };

    // Demo mode has no account, so the server would just answer "not signed in".
    if (authMode !== 'backend') {
      setMeal(blank);
      setNotice('Photo analysis is not available in demo mode. Add the meal details below, or create an account to keep a real food diary.');
      setIsAnalyzing(false);
      return;
    }

    try {
      const res = await api.food.analyze(await shrinkImage(file));
      setMeal({
        ...blank,
        name: res.food_name || '',
        category: res.category || blank.category,
        detectedItems: res.detected_items || [],
        calories: res.nutrition?.calories ?? '',
        protein: res.nutrition?.protein ?? '',
        carbs: res.nutrition?.carbohydrates ?? '',
        fat: res.nutrition?.fat ?? '',
        fiber: res.nutrition?.fiber ?? '',
        suggestion: res.suggestion || ''
      });
      const sure = res.confidence != null ? ` (about ${Math.round(res.confidence * 100)}% confident)` : '';
      setNotice(`AI estimate from your photo${sure}. Portions and hidden ingredients can't be seen exactly, so please check the values before saving.`);
    } catch (err) {
      setMeal(blank);
      setNotice(
        err.status === 501
          ? "Automatic photo recognition isn't switched on for this server yet, so please add the meal details below."
          : /manual|enter the/i.test(err.message || '')
            ? err.message
            : `${err.message || "Couldn't analyze the photo."} You can still add the meal details below.`
      );
    } finally {
      setIsAnalyzing(false);
      refreshAiStatus();
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        analyzeImage(event.target?.result, file);
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    const hasMedia = navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function';
    if (!hasMedia) {
      setCameraError('Camera is not available in this browser (it needs HTTPS). Use Upload to pick a photo instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.play().catch(() => {});
        }
      }, 0);
    } catch (err) {
      console.warn("Camera unavailable:", err.message);
      setCameraError('Could not open the camera - check that you allowed camera access. You can use Upload to pick a photo instead.');
    }
  };

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      stopCamera();
      const file = new File([blob], 'camera-capture.jpg', { type: 'image/jpeg' });
      analyzeImage(URL.createObjectURL(file), file);
    }, 'image/jpeg', 0.9);
  };

  const handleSaveMeal = () => {
    if (!meal) return;
    const name = String(meal.name || '').trim();
    if (!name) {
      showToast('Give your meal a name before saving.');
      return;
    }
    addFoodLog({
      ...meal,
      name,
      calories: toNumber(meal.calories),
      protein: toNumber(meal.protein),
      carbs: toNumber(meal.carbs),
      fat: toNumber(meal.fat),
      fiber: toNumber(meal.fiber)
    });
    setSavedToDiary(true);
  };

  const currentImg = customImage || meal?.image;

  return (
    <div style={{ maxWidth: '1000px', margin: '0 auto' }}>
      <DisclaimerBanner compact={true} />

      {/* Header */}
      <div style={{ marginBottom: '28px' }}>
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          color: 'var(--primary)',
          fontSize: '0.8rem',
          fontWeight: 700,
          textTransform: 'uppercase',
          marginBottom: '6px'
        }}>
          <Camera size={16} />
          <span>Photo Food Diary</span>
        </div>
        <h1 style={{ fontSize: '2.2rem', fontWeight: 800, marginBottom: '6px' }}>
          Snap Your Food
        </h1>
        <p style={{ fontSize: '1rem', color: 'var(--text-secondary)', margin: 0 }}>
          Photograph your meal, check the details, and keep a simple food diary.
        </p>
      </div>

      {/* Main Interactive Grid */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(360px, 100%), 1fr))',
        gap: '28px',
        alignItems: 'start'
      }}>
        {/* Left Column: Camera Viewfinder & Controls */}
        <div style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-xl)',
          padding: '24px',
          boxShadow: 'var(--shadow-md)'
        }}>
          {/* Viewfinder Preview */}
          <div style={{
            position: 'relative',
            width: '100%',
            height: '320px',
            borderRadius: 'var(--radius-lg)',
            overflow: 'hidden',
            background: '#090d16',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            {cameraActive ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover'
                }}
              />
            ) : currentImg ? (
              <img
                src={currentImg}
                alt="Meal preview"
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  filter: isAnalyzing ? 'brightness(0.6)' : 'none',
                  transition: 'filter 0.3s ease'
                }}
              />
            ) : (
              <div style={{ textAlign: 'center', color: '#94a3b8' }}>
                <Camera size={48} style={{ opacity: 0.5, marginBottom: '12px' }} />
                <p style={{ fontSize: '0.9rem' }}>No photo selected yet</p>
              </div>
            )}

            {/* Viewfinder Grid Overlay */}
            <div style={{
              position: 'absolute',
              inset: '16px',
              border: '2px dashed rgba(255, 255, 255, 0.35)',
              borderRadius: 'var(--radius-md)',
              pointerEvents: 'none',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              padding: '8px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <div style={{ width: '16px', height: '16px', borderTop: '3px solid var(--primary)', borderLeft: '3px solid var(--primary)' }} />
                <div style={{ width: '16px', height: '16px', borderTop: '3px solid var(--primary)', borderRight: '3px solid var(--primary)' }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <div style={{ width: '16px', height: '16px', borderBottom: '3px solid var(--primary)', borderLeft: '3px solid var(--primary)' }} />
                <div style={{ width: '16px', height: '16px', borderBottom: '3px solid var(--primary)', borderRight: '3px solid var(--primary)' }} />
              </div>
            </div>

            {/* Scanning Laser Line when Analyzing */}
            {isAnalyzing && (
              <div style={{
                position: 'absolute',
                left: 0,
                right: 0,
                height: '3px',
                background: 'linear-gradient(90deg, transparent, #10b981, #06b6d4, transparent)',
                boxShadow: '0 0 16px 4px #10b981',
                animation: 'laserScan 1.6s infinite ease-in-out'
              }} />
            )}

            {/* AI Loading State Text */}
            {isAnalyzing && (
              <div style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                padding: '24px',
                textAlign: 'center',
                backdropFilter: 'blur(3px)'
              }}>
                <div style={{
                  width: '46px',
                  height: '46px',
                  borderRadius: '50%',
                  border: '3px solid rgba(16, 185, 129, 0.3)',
                  borderTopColor: 'var(--primary)',
                  animation: 'spin 1s linear infinite',
                  marginBottom: '16px'
                }} />
                <h4 style={{ fontSize: '1.15rem', color: '#fff', marginBottom: '6px' }}>
                  Checking your photo...
                </h4>
                <p style={{ fontSize: '0.85rem', color: '#a7f3d0', maxWidth: '280px' }}>
                  This only takes a moment.
                </p>
              </div>
            )}
          </div>

          {/* Action Buttons: Take Photo / Capture & Cancel, Upload Image */}
          <div style={{ display: 'grid', gridTemplateColumns: cameraActive ? 'repeat(3, 1fr)' : '1fr 1fr', gap: '12px', marginTop: '18px' }}>
            {cameraActive ? (
              <>
                <button
                  onClick={handleCapturePhoto}
                  disabled={isAnalyzing}
                  className="btn-primary"
                  style={{ padding: '12px 8px', fontSize: '0.88rem' }}
                >
                  <Camera size={18} />
                  <span>Capture</span>
                </button>
                <button
                  onClick={stopCamera}
                  className="btn-secondary"
                  style={{ padding: '12px 8px', fontSize: '0.88rem' }}
                >
                  <X size={18} />
                  <span>Close</span>
                </button>
              </>
            ) : (
              <button
                onClick={startCamera}
                disabled={isAnalyzing}
                className="btn-primary"
                style={{ padding: '12px 8px', fontSize: '0.88rem' }}
              >
                <Camera size={18} />
                <span>Take Photo</span>
              </button>
            )}

            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isAnalyzing}
              className="btn-secondary"
              style={{ padding: '12px 8px', fontSize: '0.88rem' }}
            >
              <Upload size={18} />
              <span>Upload</span>
            </button>

            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept="image/*"
              capture="environment"
              style={{ display: 'none' }}
            />
          </div>

          {aiStatus && (
            <div style={{ marginTop: '12px', fontSize: '0.78rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Sparkles size={14} color={aiStatus.photo_analysis ? 'var(--primary)' : 'var(--text-muted)'} />
              <span>
                {aiStatus.photo_analysis
                  ? `AI estimates are on - ${aiStatus.left_today} of ${aiStatus.daily_limit} photo analyses left today.`
                  : 'AI estimates are not switched on here - you will enter the values yourself.'}
              </span>
            </div>
          )}

          {cameraError && (
            <div style={{
              marginTop: '14px',
              fontSize: '0.78rem',
              color: '#f59e0b',
              background: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.3)',
              padding: '8px 12px',
              borderRadius: 'var(--radius-sm)'
            }}>
              {cameraError}
            </div>
          )}

          {/* Common meals to start from */}
          <div style={{ marginTop: '22px' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              Or start from a common meal:
            </span>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', marginTop: '10px' }}>
              {FOOD_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  onClick={() => loadPreset(preset)}
                  disabled={isAnalyzing}
                  style={{
                    padding: '8px 10px',
                    textAlign: 'left',
                    background: meal?.id === preset.id ? 'rgba(16, 185, 129, 0.1)' : 'var(--bg-subtle)',
                    border: meal?.id === preset.id ? '1px solid var(--primary)' : '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: 'var(--text-main)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    cursor: 'pointer'
                  }}
                >
                  <img
                    src={preset.image}
                    alt={preset.name}
                    style={{ width: '28px', height: '28px', borderRadius: '6px', objectFit: 'cover' }}
                  />
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {preset.name.split(' ')[0]} {preset.name.split(' ')[1]}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Meal details (editable) */}
        <div style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-xl)',
          padding: '24px',
          boxShadow: 'var(--shadow-md)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Sparkles size={20} color="var(--primary)" />
              <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0 }}>
                Meal Details
              </h3>
            </div>
            <span className="badge-tag badge-emerald">Editable</span>
          </div>

          {!meal ? (
            <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '36px 12px' }}>
              <Camera size={40} style={{ opacity: 0.4, marginBottom: '10px' }} />
              <p style={{ fontSize: '0.92rem', margin: '0 0 6px 0', color: 'var(--text-secondary)', fontWeight: 600 }}>
                No meal selected yet
              </p>
              <p style={{ fontSize: '0.84rem', margin: 0, lineHeight: 1.5 }}>
                Take or upload a photo, or start from a common meal, then check the details and save it to your food diary.
              </p>
            </div>
          ) : (
            <div>
              {notice && (
                <div style={{
                  display: 'flex',
                  gap: '8px',
                  padding: '10px 12px',
                  marginBottom: '16px',
                  background: 'rgba(245, 158, 11, 0.1)',
                  border: '1px solid rgba(245, 158, 11, 0.3)',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '0.8rem',
                  lineHeight: 1.45,
                  color: 'var(--text-secondary)'
                }}>
                  <Info size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
                  <span>{notice}</span>
                </div>
              )}

              <label style={{ display: 'block', marginBottom: '16px' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '5px' }}>
                  Meal name
                </span>
                <input
                  type="text"
                  value={meal.name}
                  onChange={(e) => updateMeal({ name: e.target.value })}
                  placeholder="e.g. Chicken salad"
                  maxLength={120}
                  style={{ width: '100%', padding: '11px 14px', fontSize: '0.92rem' }}
                />
              </label>

              {meal.detectedItems?.length > 0 && (
                <div style={{ marginBottom: '16px' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Likely ingredients:</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                    {meal.detectedItems.map((item) => (
                      <span
                        key={item}
                        style={{
                          fontSize: '0.78rem',
                          fontWeight: 500,
                          background: 'var(--bg-subtle)',
                          border: '1px solid var(--border-subtle)',
                          padding: '3px 10px',
                          borderRadius: '999px',
                          color: 'var(--text-main)'
                        }}
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div style={{
                background: 'var(--bg-subtle)',
                borderRadius: 'var(--radius-lg)',
                padding: '16px',
                marginBottom: '20px'
              }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(110px, 100%), 1fr))', gap: '10px' }}>
                  {[
                    { key: 'calories', label: 'Calories (kcal)', icon: <Flame size={14} color="#ef4444" /> },
                    { key: 'protein', label: 'Protein (g)' },
                    { key: 'carbs', label: 'Carbs (g)' },
                    { key: 'fat', label: 'Fat (g)' },
                    { key: 'fiber', label: 'Fiber (g)' }
                  ].map((field) => (
                    <label key={field.key} style={{ display: 'block' }}>
                      <span style={{
                        fontSize: '0.72rem',
                        color: 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontWeight: 600,
                        marginBottom: '4px'
                      }}>
                        {field.icon}{field.label}
                      </span>
                      <input
                        type="number"
                        min="0"
                        inputMode="decimal"
                        value={meal[field.key]}
                        onChange={(e) => updateMeal({ [field.key]: e.target.value })}
                        placeholder="0"
                        style={{ width: '100%', padding: '9px 10px', fontSize: '0.92rem' }}
                      />
                    </label>
                  ))}
                </div>
              </div>

              {meal.suggestion && (
                <div style={{
                  background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(6, 182, 212, 0.08) 100%)',
                  border: '1px solid rgba(16, 185, 129, 0.25)',
                  borderRadius: 'var(--radius-md)',
                  padding: '16px',
                  marginBottom: '18px'
                }}>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
                    {meal.suggestion}
                  </p>
                </div>
              )}

              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px',
                background: 'var(--bg-subtle)',
                borderRadius: 'var(--radius-sm)',
                fontSize: '0.76rem',
                color: 'var(--text-muted)',
                marginBottom: '20px'
              }}>
                <Info size={16} style={{ flexShrink: 0 }} />
                <span>
                  <strong>Notice:</strong> Nutrition values are estimates for awareness purposes only. Not a medical dietary prescription.
                </span>
              </div>

              <div style={{ display: 'flex', gap: '12px' }}>
                <button
                  onClick={handleSaveMeal}
                  disabled={savedToDiary}
                  className="btn-primary"
                  style={{
                    flex: 1,
                    padding: '12px',
                    fontSize: '0.92rem',
                    opacity: savedToDiary ? 0.7 : 1
                  }}
                >
                  {savedToDiary ? (
                    <>
                      <CheckCircle2 size={18} />
                      <span>Saved to Food Diary</span>
                    </>
                  ) : (
                    <>
                      <Save size={18} />
                      <span>Save to Food Diary</span>
                    </>
                  )}
                </button>

                <button
                  onClick={() => setActiveView('dashboard')}
                  className="btn-secondary"
                  style={{ padding: '12px 18px', fontSize: '0.92rem' }}
                >
                  Dashboard
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
