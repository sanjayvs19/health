import React, { useState, useEffect, useRef } from 'react';
import { useWellness } from '../../context/WellnessContext';
import { SPEAK_PRESETS } from '../../types/data';
import DisclaimerBanner from '../common/DisclaimerBanner';
import {
  Mic,
  MicOff,
  Sparkles,
  CheckCircle2,
  Volume2,
  BrainCircuit,
  Save,
  RefreshCw,
  Info,
  Radio,
  Clock,
  BatteryCharging
} from 'lucide-react';

export default function SpeakView() {
  const { addVoiceLog, setActiveView, showToast } = useWellness();

  const [isListening, setIsListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [statusText, setStatusText] = useState('Tap the microphone to speak');
  const [typedText, setTypedText] = useState('');
  const [transcription, setTranscription] = useState('');
  const [understanding, setUnderstanding] = useState({});
  const [guidance, setGuidance] = useState('');
  const [hasProcessed, setHasProcessed] = useState(false);
  const [savedToJournal, setSavedToJournal] = useState(false);

  // Web Speech API reference if available
  const recognitionRef = useRef(null);

  // Simple keyword reader: turns what was said / typed into a few wellness tags.
  // It runs instantly in the browser - nothing is sent anywhere until the user saves.
  const processVoiceInput = (text) => {
    const clean = String(text || '').trim();
    if (!clean) return;

    setIsListening(false);
    setTranscription(clean);
    setSavedToJournal(false);

    const lower = clean.toLowerCase();
    const isPoorSleep = ['sleep', 'tired', 'insomnia', 'exhausted', 'restless'].some((w) => lower.includes(w));
    const isWorkout = ['run', 'jog', 'workout', 'gym', 'walk', 'exercise', 'stretch'].some((w) => lower.includes(w));
    const isHeadache = ['headache', 'pain', 'stress', 'anxious', 'tense'].some((w) => lower.includes(w));

    setUnderstanding({
      sleep: isPoorSleep ? 'Poor / Disrupted' : 'Normal',
      energy: isPoorSleep ? 'Low' : isWorkout ? 'High' : 'Moderate',
      mood: isHeadache ? 'Stressed' : isPoorSleep ? 'Tired' : 'Good'
    });

    let suggest = 'Keep an eye on regular sleep, staying hydrated, and taking brief mindful breaks.';
    if (isWorkout) {
      suggest = 'Nice work staying active! Remember to replenish fluids and gently stretch any tight muscle groups.';
    } else if (isHeadache) {
      suggest = 'Screen fatigue and dehydration often go along with mild headaches. A glass of water and a 10-minute eye rest can help. If it persists, talk to a healthcare professional.';
    } else if (isPoorSleep) {
      suggest = 'A consistent bedtime and less late caffeine can help with rest. If poor sleep continues, consider talking to a healthcare professional.';
    }
    setGuidance(suggest);
    setStatusText('Done - check the notes on the right, then log them.');
    setHasProcessed(true);
  };

  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSpeechSupported(false);
      setStatusText("Voice input isn't supported in this browser - type below instead (Chrome and Edge support it).");
      return undefined;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = navigator.language || 'en-US';

    recognition.onstart = () => {
      setIsListening(true);
      setStatusText('Listening...');
    };

    recognition.onresult = (event) => {
      const speechResult = event.results[0][0].transcript;
      setTypedText(speechResult);
      processVoiceInput(speechResult);
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      setStatusText(
        event.error === 'not-allowed' || event.error === 'service-not-allowed'
          ? 'Microphone access is blocked. Allow it in your browser settings, or type below instead.'
          : event.error === 'no-speech'
            ? "I didn't catch anything. Tap the microphone and try again, or type below."
            : 'Voice input ran into a problem. You can type below instead.'
      );
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    return () => {
      recognition.onresult = null;
      recognition.onend = null;
      recognition.onerror = null;
      try { recognition.abort(); } catch { /* not started */ }
    };
  }, []);

  const handleMicClick = () => {
    if (!recognitionRef.current) return;
    if (isListening) {
      recognitionRef.current.stop();
      return;
    }
    try {
      recognitionRef.current.start();
    } catch {
      setStatusText('Could not start the microphone. You can type below instead.');
    }
  };

  const handleSaveToHistory = () => {
    if (!hasProcessed || !transcription.trim()) return;
    addVoiceLog(transcription, understanding);
    setSavedToJournal(true);
  };

  return (
    <div style={{ maxWidth: '1000px', margin: '0 auto' }}>
      <DisclaimerBanner compact={true} />

      {/* Header */}
      <div style={{ marginBottom: '28px' }}>
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          color: 'var(--secondary)',
          fontSize: '0.8rem',
          fontWeight: 700,
          textTransform: 'uppercase',
          marginBottom: '6px'
        }}>
          <Mic size={16} />
          <span>Voice Wellness Journal</span>
        </div>
        <h1 style={{ fontSize: '2.2rem', fontWeight: 800, marginBottom: '6px' }}>
          Speak to HealthSnap
        </h1>
        <p style={{ fontSize: '1rem', color: 'var(--text-secondary)', margin: 0 }}>
          Say or type how you're feeling, and keep a quick wellness note.
        </p>
      </div>

      {/* Main Grid */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(360px, 100%), 1fr))',
        gap: '28px',
        alignItems: 'start'
      }}>
        {/* Left Column: Voice Interface & Microphone */}
        <div style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-xl)',
          padding: '32px 24px',
          boxShadow: 'var(--shadow-md)',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center'
        }}>
          {/* Audio Wave Visualizer Bars */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            height: '48px',
            marginBottom: '24px'
          }}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((bar) => (
              <div
                key={bar}
                style={{
                  width: '5px',
                  borderRadius: '999px',
                  background: isListening
                    ? 'linear-gradient(180deg, var(--secondary) 0%, var(--primary) 100%)'
                    : 'var(--border-subtle)',
                  height: isListening ? `${12 + (bar % 4) * 8}px` : '8px',
                  animation: isListening ? `audioWave 0.8s ease-in-out infinite alternate ${bar * 0.1}s` : 'none',
                  transition: 'height 0.2s ease'
                }}
              />
            ))}
          </div>

          {/* Large Center Microphone Button */}
          <div style={{ position: 'relative', marginBottom: '20px' }}>
            {isListening && (
              <div style={{
                position: 'absolute',
                inset: '-16px',
                borderRadius: '50%',
                background: 'rgba(6, 182, 212, 0.25)',
                animation: 'pulseGlow 1.5s infinite'
              }} />
            )}

            <button
              onClick={handleMicClick}
              disabled={!speechSupported}
              aria-label={isListening ? 'Stop listening' : 'Start speaking'}
              style={{
                opacity: speechSupported ? 1 : 0.45,
                cursor: speechSupported ? 'pointer' : 'not-allowed',
                width: '110px',
                height: '110px',
                borderRadius: '50%',
                background: isListening
                  ? 'linear-gradient(135deg, #06b6d4 0%, #0891b2 100%)'
                  : 'linear-gradient(135deg, var(--primary) 0%, #0d9488 100%)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: isListening
                  ? '0 0 35px rgba(6, 182, 212, 0.6)'
                  : '0 8px 24px rgba(16, 185, 129, 0.4)',
                transform: isListening ? 'scale(1.05)' : 'scale(1)',
                transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                position: 'relative',
                zIndex: 2
              }}
              title={isListening ? 'Click to stop listening' : 'Click to start speaking'}
            >
              {isListening ? (
                <Radio size={46} className="animate-pulse" />
              ) : (
                <Mic size={46} />
              )}
            </button>
          </div>

          {/* Status Text Indicator */}
          <div style={{
            fontSize: '0.92rem',
            fontWeight: 700,
            color: isListening ? 'var(--secondary)' : 'var(--text-main)',
            marginBottom: '6px'
          }}>
            {statusText}
          </div>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0, maxWidth: '280px' }}>
            {isListening
              ? 'Speak now - tap again to stop.'
              : 'Your browser turns speech into text. Nothing is saved until you choose to log it.'}
          </p>

          {/* Typing fallback / editor */}
          <div style={{ width: '100%', marginTop: '24px', textAlign: 'left' }}>
            <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '8px' }}>
              Or type it
            </label>
            <textarea
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder="e.g. I slept badly and feel tired today"
              rows={3}
              maxLength={600}
              style={{ width: '100%', padding: '12px 14px', fontSize: '0.9rem', resize: 'vertical' }}
            />
            <button
              onClick={() => processVoiceInput(typedText)}
              disabled={!typedText.trim() || isListening}
              className="btn-secondary"
              style={{ width: '100%', padding: '10px', fontSize: '0.88rem', marginTop: '8px' }}
            >
              Read my note
            </button>
          </div>

          {/* Preset Prompts Selector */}
          <div style={{ width: '100%', marginTop: '28px', textAlign: 'left' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              Example phrases (tap to use):
            </span>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
              {SPEAK_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  onClick={() => setTypedText(preset.transcription)}
                  disabled={isListening}
                  style={{
                    padding: '10px 14px',
                    textAlign: 'left',
                    background: typedText === preset.transcription ? 'rgba(6, 182, 212, 0.1)' : 'var(--bg-subtle)',
                    border: typedText === preset.transcription ? '1px solid var(--secondary)' : '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    cursor: 'pointer',
                    transition: 'all var(--transition-fast)'
                  }}
                >
                  <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-main)', marginBottom: '2px' }}>
                    {preset.label}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontStyle: 'italic', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    "{preset.transcription}"
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: what was picked up & guidance */}
        <div style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-xl)',
          padding: '28px',
          boxShadow: 'var(--shadow-md)'
        }}>
          {!hasProcessed ? (
            <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '48px 12px' }}>
              <Mic size={40} style={{ opacity: 0.4, marginBottom: '10px' }} />
              <p style={{ fontSize: '0.95rem', margin: '0 0 6px 0', color: 'var(--text-secondary)', fontWeight: 600 }}>
                Nothing recorded yet
              </p>
              <p style={{ fontSize: '0.84rem', margin: 0, lineHeight: 1.5 }}>
                Speak or type how you feel. We'll pull out sleep, energy and mood cues, and you can log them to your wellness history.
              </p>
            </div>
          ) : (
          <>
          {/* Transcribed Speech Card */}
          <div style={{ marginBottom: '22px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                What you said
              </span>
              <span className="badge-tag badge-blue">Your words</span>
            </div>

            <div style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-md)',
              padding: '16px',
              fontSize: '0.95rem',
              color: 'var(--text-main)',
              lineHeight: 1.5,
              fontStyle: 'italic'
            }}>
              "{transcription}"
            </div>
          </div>

          {/* AI Understanding Section */}
          <div style={{ marginBottom: '22px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
              <BrainCircuit size={20} color="var(--accent-purple)" />
              <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: 0 }}>
                What we picked up
              </h3>
            </div>

            <div style={{
              background: 'var(--bg-app)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-lg)',
              padding: '16px'
            }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Wellness cues found in your note (keyword-based):
              </span>

              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(130px, 100%), 1fr))',
                gap: '10px',
                marginTop: '10px'
              }}>
                {Object.entries(understanding).map(([key, val]) => (
                  <div
                    key={key}
                    style={{
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                      padding: '10px',
                      borderRadius: 'var(--radius-md)'
                    }}
                  >
                    <span style={{
                      fontSize: '0.72rem',
                      color: 'var(--text-muted)',
                      textTransform: 'capitalize',
                      display: 'block',
                      fontWeight: 600
                    }}>
                      {key}
                    </span>
                    <strong style={{
                      fontSize: '0.92rem',
                      color: val === 'Poor' || val === 'Low' || val === 'Tired' ? '#f59e0b' : 'var(--primary)'
                    }}>
                      {val}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Suggested Guidance Box */}
          <div style={{
            background: 'linear-gradient(135deg, rgba(6, 182, 212, 0.08) 0%, rgba(16, 185, 129, 0.08) 100%)',
            border: '1px solid rgba(6, 182, 212, 0.25)',
            borderRadius: 'var(--radius-lg)',
            padding: '18px',
            marginBottom: '20px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <Sparkles size={18} color="var(--secondary)" />
              <h4 style={{ fontSize: '0.92rem', fontWeight: 700, margin: 0, color: 'var(--secondary)' }}>
                Suggested Guidance
              </h4>
            </div>
            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.55 }}>
              "{guidance}"
            </p>
          </div>

          {/* Non-Diagnostic Medical Statement */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px',
            background: 'var(--bg-subtle)',
            borderRadius: 'var(--radius-sm)',
            fontSize: '0.75rem',
            color: 'var(--text-muted)',
            marginBottom: '22px'
          }}>
            <Info size={16} style={{ flexShrink: 0 }} />
            <span>
              <strong>Notice:</strong> HealthSnap does not make clinical diagnoses. Consult a medical professional for persisting symptoms.
            </span>
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: '12px' }}>
            <button
              onClick={handleSaveToHistory}
              disabled={savedToJournal}
              className="btn-primary"
              style={{
                flex: 1,
                padding: '12px',
                fontSize: '0.92rem',
                opacity: savedToJournal ? 0.7 : 1
              }}
            >
              {savedToJournal ? (
                <>
                  <CheckCircle2 size={18} />
                  <span>Logged to Wellness History</span>
                </>
              ) : (
                <>
                  <Save size={18} />
                  <span>Log to Wellness History</span>
                </>
              )}
            </button>

            <button
              onClick={() => setActiveView('journal')}
              className="btn-secondary"
              style={{ padding: '12px 18px', fontSize: '0.92rem' }}
            >
              View Journal
            </button>
          </div>
          </>
          )}
        </div>
      </div>
    </div>
  );
}
