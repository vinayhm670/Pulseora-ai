import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
  Plus,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { detectLanguageFromText, normalizeForSpeech, type DetectedLang } from '../lib/speechNormalization';
import type { IntegrationStatuses } from '../lib/types';

interface AiMessageItem {
  id: string;
  role: 'user' | 'assistant';
  language: DetectedLang;
  writtenText: string;
  spokenText: string;
  toolsUsed: string[];
  createdAt: string;
}

interface AiConversationSummary {
  id: string;
  title: string;
  language: string;
  updated_at: string;
}

interface AiCompanionModuleProps {
  integrations: IntegrationStatuses | null;
}

export function AiCompanionModule({ integrations }: AiCompanionModuleProps) {
  const [conversations, setConversations] = useState<AiConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<AiMessageItem[]>([]);
  const [inputText, setInputText] = useState('');
  const [language, setLanguage] = useState<'auto' | 'en' | 'kn' | 'hi'>('auto');
  const [tone, setTone] = useState('Warm supportive');
  const [voiceName, setVoiceName] = useState('Kore');
  const [speechSpeed, setSpeechSpeed] = useState(1.0);
  const [autoPlay, setAutoPlay] = useState(false);
  const [textOnlyMode, setTextOnlyMode] = useState(false);
  const [showSpokenPreview, setShowSpokenPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Voice recording & playback state
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [micStatus, setMicStatus] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [lastSpokenPayload, setLastSpokenPayload] = useState<{ text: string; lang: DetectedLang } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    loadConversations();
    loadVoicePrefs();
    return () => {
      stopPlayback();
    };
  }, []);

  async function loadConversations() {
    try {
      const list = await apiRequest<AiConversationSummary[]>('/api/ai/conversations');
      setConversations(list);
    } catch {
      // ignore initial empty load errors
    }
  }

  async function loadVoicePrefs() {
    try {
      const prefs = await apiRequest<{
        language: 'auto' | 'en' | 'kn' | 'hi';
        voiceName: string;
        tone: string;
        speechSpeed: number;
        autoPlay: boolean;
        textOnlyMode: boolean;
      }>('/api/ai/voice-preferences');
      setLanguage(prefs.language);
      setVoiceName(prefs.voiceName);
      setTone(prefs.tone);
      setSpeechSpeed(prefs.speechSpeed);
      setAutoPlay(prefs.autoPlay);
      setTextOnlyMode(prefs.textOnlyMode);
    } catch {
      // keep defaults
    }
  }

  async function saveVoicePrefs(next: Partial<{
    language: 'auto' | 'en' | 'kn' | 'hi';
    voiceName: string;
    tone: string;
    speechSpeed: number;
    autoPlay: boolean;
    textOnlyMode: boolean;
  }>) {
    const payload = {
      language: next.language ?? language,
      voiceName: next.voiceName ?? voiceName,
      tone: next.tone ?? tone,
      speechSpeed: next.speechSpeed ?? speechSpeed,
      autoPlay: next.autoPlay ?? autoPlay,
      textOnlyMode: next.textOnlyMode ?? textOnlyMode,
    };
    await apiRequest('/api/ai/voice-preferences', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }).catch(() => {});
  }

  async function openConversation(convId: string) {
    setActiveConvId(convId);
    const rows = await apiRequest<AiMessageItem[]>(`/api/ai/conversations/${convId}/messages`);
    setMessages(rows);
  }

  function startNewChat() {
    stopPlayback();
    setActiveConvId(undefined);
    setMessages([]);
    setError(null);
  }

  function stopPlayback() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setIsPaused(false);
  }

  function pauseOrResumePlayback() {
    if (audioRef.current) {
      if (audioRef.current.paused) {
        audioRef.current.play();
        setIsPaused(false);
      } else {
        audioRef.current.pause();
        setIsPaused(true);
      }
      return;
    }
    if ('speechSynthesis' in window) {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
        setIsPaused(false);
      } else {
        window.speechSynthesis.pause();
        setIsPaused(true);
      }
    }
  }

  async function speakText(writtenText: string, spokenReadyText: string, msgLang: DetectedLang) {
    if (textOnlyMode) return;
    stopPlayback();
    const cleanText = spokenReadyText || normalizeForSpeech(writtenText, { language: msgLang });
    if (!cleanText) return;

    setLastSpokenPayload({ text: cleanText, lang: msgLang });
    setIsSpeaking(true);
    setIsPaused(false);

    try {
      const tts = await apiRequest<{ audioBase64: string; mimeType: string }>('/api/ai/tts', {
        method: 'POST',
        body: JSON.stringify({
          text: cleanText,
          language: msgLang,
          voiceName,
          tone,
        }),
      });
      const audio = new Audio(`data:${tts.mimeType};base64,${tts.audioBase64}`);
      audio.playbackRate = speechSpeed;
      audioRef.current = audio;
      audio.onended = () => {
        setIsSpeaking(false);
        setIsPaused(false);
      };
      audio.onerror = () => {
        setIsSpeaking(false);
        setIsPaused(false);
      };
      await audio.play();
    } catch {
      // Fallback to browser SpeechSynthesis strictly when server TTS fails or key unavailable
      if ('speechSynthesis' in window) {
        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.lang = msgLang === 'kn' ? 'kn-IN' : msgLang === 'hi' ? 'hi-IN' : 'en-US';
        utterance.rate = speechSpeed;
        utterance.onend = () => {
          setIsSpeaking(false);
          setIsPaused(false);
        };
        utterance.onerror = () => {
          setIsSpeaking(false);
          setIsPaused(false);
        };
        window.speechSynthesis.speak(utterance);
      } else {
        setIsSpeaking(false);
      }
    }
  }

  async function handleSendMessage(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || sending) return;

    // Interrupt any ongoing assistant speech when user sends a new turn
    stopPlayback();
    setError(null);
    setSending(true);

    const detected = language === 'auto' ? detectLanguageFromText(trimmed) : language;
    const optimisticUser: AiMessageItem = {
      id: `local_${Date.now()}`,
      role: 'user',
      language: detected,
      writtenText: trimmed,
      spokenText: '',
      toolsUsed: [],
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);
    setInputText('');

    try {
      const res = await apiRequest<{
        conversationId: string;
        language: DetectedLang;
        writtenText: string;
        spokenText: string;
        toolsUsed: string[];
      }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: activeConvId,
          message: trimmed,
          preferredLanguage: language,
          tone,
          voiceMode: autoPlay && !textOnlyMode,
        }),
      });

      setActiveConvId(res.conversationId);
      const aiMsg: AiMessageItem = {
        id: `ai_${Date.now()}`,
        role: 'assistant',
        language: res.language,
        writtenText: res.writtenText,
        spokenText: res.spokenText,
        toolsUsed: res.toolsUsed,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, aiMsg]);
      loadConversations();

      if (autoPlay && !textOnlyMode) {
        speakText(res.writtenText, res.spokenText, res.language);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Gemini AI Companion.');
    } finally {
      setSending(false);
    }
  }

  async function toggleMicRecording() {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }

    stopPlayback();
    setMicStatus(null);
    setError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicStatus('Microphone API is unavailable in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 200) {
          setMicStatus('Empty recording captured. Please speak clearly and try again.');
          return;
        }
        setTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const resStr = String(reader.result || '');
              const comma = resStr.indexOf(',');
              resolve(comma >= 0 ? resStr.slice(comma + 1) : resStr);
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });

          const stt = await apiRequest<{ transcript: string; detectedLanguage: DetectedLang }>('/api/ai/transcribe', {
            method: 'POST',
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: blob.type || 'audio/webm',
              hintLanguage: language,
            }),
          });

          if (!stt.transcript) {
            setMicStatus('No speech detected in audio. Please try again or type your message.');
          } else {
            setInputText(stt.transcript);
            setMicStatus(`Transcribed (${stt.detectedLanguage.toUpperCase()}). Review or edit before sending.`);
          }
        } catch (err) {
          setMicStatus(err instanceof Error ? err.message : 'Audio transcription failed.');
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setMicStatus('Listening... Click microphone again to stop and transcribe.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone access denied';
      setMicStatus(`Microphone permission/device error: ${msg}`);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Sidebar: Conversations & Voice Controls */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-lg font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-2">
              <Bot className="w-5 h-5" />
              <span>AI Companion</span>
            </h1>
            <button
              type="button"
              onClick={startNewChat}
              className="px-3 py-1.5 rounded-lg bg-[#123C3A] text-white text-xs font-semibold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Chat</span>
            </button>
          </div>
          <p className="text-xs text-[#788783] dark:text-[#96ACA8]">
            Gemini Status: <strong>{integrations?.gemini.status || 'Checking...'}</strong> · Model: {integrations?.gemini.model || 'gemini-4-hydrogen'}
          </p>

          <div className="space-y-3 pt-2 border-t border-[#344442]/10 dark:border-[#24423E]">
            <div>
              <label htmlFor="ai-lang" className="block text-xs font-semibold mb-1">Language (Auto-Detect + Fallback)</label>
              <select
                id="ai-lang"
                value={language}
                onChange={(e) => {
                  const val = e.target.value as 'auto' | 'en' | 'kn' | 'hi';
                  setLanguage(val);
                  saveVoicePrefs({ language: val });
                }}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              >
                <option value="auto">Auto-Detect (Kannada / English / Hindi)</option>
                <option value="en">English</option>
                <option value="kn">Kannada (ಕನ್ನಡ)</option>
                <option value="hi">Hindi (हिन्दी)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="ai-voice" className="block text-xs font-semibold mb-1">Voice</label>
                <select
                  id="ai-voice"
                  value={voiceName}
                  onChange={(e) => {
                    setVoiceName(e.target.value);
                    saveVoicePrefs({ voiceName: e.target.value });
                  }}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                >
                  <option value="Kore">Kore (Balanced)</option>
                  <option value="Zephyr">Zephyr (Warm)</option>
                  <option value="Puck">Puck (Bright)</option>
                  <option value="Charon">Charon (Calm)</option>
                  <option value="Fenrir">Fenrir (Deep)</option>
                </select>
              </div>
              <div>
                <label htmlFor="ai-tone" className="block text-xs font-semibold mb-1">Tone</label>
                <select
                  id="ai-tone"
                  value={tone}
                  onChange={(e) => {
                    setTone(e.target.value);
                    saveVoicePrefs({ tone: e.target.value });
                  }}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                >
                  <option value="Warm supportive">Warm Supportive</option>
                  <option value="Calm professional">Calm Professional</option>
                  <option value="Friendly">Friendly</option>
                  <option value="Clear informative">Clear Informative</option>
                  <option value="Gentle healthcare assistant">Gentle Healthcare</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="ai-speed" className="block text-xs font-semibold mb-1">
                Speech Speed: <span className="font-mono-tabular">{speechSpeed.toFixed(1)}x</span>
              </label>
              <input
                id="ai-speed"
                type="range"
                min={0.7}
                max={1.4}
                step={0.1}
                value={speechSpeed}
                onChange={(e) => {
                  const sp = Number(e.target.value);
                  setSpeechSpeed(sp);
                  saveVoicePrefs({ speechSpeed: sp });
                }}
                className="w-full"
              />
            </div>

            <div className="flex flex-col gap-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoPlay}
                  onChange={(e) => {
                    setAutoPlay(e.target.checked);
                    saveVoicePrefs({ autoPlay: e.target.checked });
                  }}
                />
                <span>Auto-play voice responses</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={textOnlyMode}
                  onChange={(e) => {
                    setTextOnlyMode(e.target.checked);
                    if (e.target.checked) stopPlayback();
                    saveVoicePrefs({ textOnlyMode: e.target.checked });
                  }}
                />
                <span>Text-only mode (mute speech synthesis)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSpokenPreview}
                  onChange={(e) => setShowSpokenPreview(e.target.checked)}
                />
                <span>Inspect speech-normalized script</span>
              </label>
            </div>

            {/* Active Audio Playback Controls */}
            <div className="pt-2 border-t border-[#344442]/10 dark:border-[#24423E] flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!isSpeaking}
                onClick={pauseOrResumePlayback}
                className="px-2.5 py-1.5 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
              >
                {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                <span>{isPaused ? 'Resume' : 'Pause'}</span>
              </button>
              <button
                type="button"
                disabled={!isSpeaking}
                onClick={stopPlayback}
                className="px-2.5 py-1.5 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Stop</span>
              </button>
              <button
                type="button"
                disabled={!lastSpokenPayload || textOnlyMode}
                onClick={() =>
                  lastSpokenPayload && speakText(lastSpokenPayload.text, lastSpokenPayload.text, lastSpokenPayload.lang)
                }
                className="px-2.5 py-1.5 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Replay</span>
              </button>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-5 space-y-3">
          <h2 className="font-display text-sm font-semibold">Recent Conversations</h2>
          {conversations.length === 0 ? (
            <p className="text-xs text-[#788783] dark:text-[#96ACA8]">No past conversations yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => openConversation(c.id)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs truncate transition-colors ${
                    activeConvId === c.id
                      ? 'bg-[#DCECE5] dark:bg-[#19312E] font-semibold'
                      : 'hover:bg-[#F5F2EA] dark:hover:bg-[#0D1B1A]'
                  }`}
                >
                  {c.title}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Chat Panel */}
      <div className="lg:col-span-8 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] flex flex-col min-h-[580px]">
        <div className="p-4 border-b border-[#344442]/10 dark:border-[#24423E] flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-[#123C3A] dark:text-[#DCECE5]">
              PULSEORA Multilingual Health Assistant
            </p>
            <p className="text-xs text-[#788783] dark:text-[#96ACA8]">
              AI assistant for education and authorized health-record queries — not a substitute for professional medical diagnosis.
            </p>
          </div>
          {textOnlyMode ? (
            <span className="text-xs text-[#788783] flex items-center gap-1">
              <VolumeX className="w-3.5 h-3.5" /> Text-only
            </span>
          ) : (
            <span className="text-xs text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-1">
              <Volume2 className="w-3.5 h-3.5" /> Speech ready
            </span>
          )}
        </div>

        <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[460px]">
          {messages.length === 0 && (
            <div className="p-6 rounded-xl bg-[#F5F2EA]/70 dark:bg-[#0D1B1A] space-y-3">
              <p className="text-sm font-semibold text-[#123C3A] dark:text-[#DCECE5]">
                Ask naturally in English, Kannada (ಕನ್ನಡ), or Hindi (हिन्दी)
              </p>
              <p className="text-xs text-[#788783] dark:text-[#96ACA8]">
                I can summarize your stored health readings, explain medicine schedules, check smartwatch status, review SHAKTI safety readiness, translate guidance, or speak responses naturally without reading technical symbols aloud.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {[
                  'Summarize my current health readings and medicine schedule',
                  'ನನ್ನ ಆರೋಗ್ಯ ಮತ್ತು ಔಷಧಿ ವೇಳಾಪಟ್ಟಿಯ ಮಾಹಿತಿ ನೀಡಿ',
                  'मेरे स्वास्थ्य रिकॉर्ड और दवाइयों की जानकारी दें',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setInputText(sample)}
                    className="px-3 py-1.5 rounded-lg border border-[#344442]/15 dark:border-[#24423E] bg-white dark:bg-[#132624] text-xs hover:bg-[#DCECE5]/40 text-left"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-xl p-4 text-sm space-y-2 ${
                  m.role === 'user'
                    ? 'bg-[#123C3A] text-white'
                    : 'bg-[#F5F2EA] dark:bg-[#0D1B1A] text-[#344442] dark:text-[#E8EFED] border border-[#344442]/10 dark:border-[#24423E]'
                }`}
              >
                <p className="whitespace-pre-wrap leading-relaxed">{m.writtenText}</p>

                {m.role === 'assistant' && showSpokenPreview && m.spokenText && (
                  <div className="pt-2 border-t border-[#344442]/10 dark:border-[#24423E] text-xs text-[#788783] dark:text-[#96ACA8]">
                    <span className="font-semibold">Speech-normalized script:</span> {m.spokenText}
                  </div>
                )}

                {m.role === 'assistant' && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-[#788783] dark:text-[#96ACA8]">
                    <span>
                      Lang: {m.language.toUpperCase()}
                      {m.toolsUsed.length > 0 ? ` · Tools: ${m.toolsUsed.join(', ')}` : ''}
                    </span>
                    {!textOnlyMode && (
                      <button
                        type="button"
                        onClick={() => speakText(m.writtenText, m.spokenText, m.language)}
                        className="font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-1 hover:underline"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Listen</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="text-xs text-[#788783] dark:text-[#96ACA8]">
              Thinking and querying authorized health tools...
            </div>
          )}
        </div>

        {error && (
          <div role="alert" className="mx-5 mb-3 p-3 rounded-lg bg-[#D97770]/15 text-xs text-[#9E352E] dark:text-[#F4B4AF]">
            {error}
          </div>
        )}
        {micStatus && (
          <div role="status" className="mx-5 mb-3 p-2.5 rounded-lg bg-[#DCECE5]/60 dark:bg-[#19312E] text-xs">
            {micStatus}
          </div>
        )}

        <form onSubmit={handleSendMessage} className="p-4 border-t border-[#344442]/10 dark:border-[#24423E] flex items-center gap-2.5">
          <button
            type="button"
            aria-label={recording ? 'Stop voice recording' : 'Start voice recording'}
            onClick={toggleMicRecording}
            disabled={transcribing}
            className={`p-3 rounded-lg border transition-colors shrink-0 ${
              recording
                ? 'bg-[#C24139] text-white border-[#C24139]'
                : 'border-[#344442]/20 dark:border-[#24423E] hover:bg-[#F5F2EA] dark:hover:bg-[#19312E]'
            }`}
          >
            {recording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <input
            type="text"
            aria-label="Message AI Companion"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={transcribing ? 'Transcribing speech...' : 'Ask in Kannada, English, or Hindi...'}
            className="flex-1 px-3.5 py-2.5 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
          />

          <button
            type="submit"
            disabled={sending || !inputText.trim()}
            className="px-4 py-2.5 rounded-lg bg-[#123C3A] hover:bg-[#194E4B] text-white text-sm font-semibold flex items-center gap-1.5 disabled:opacity-50 shrink-0"
          >
            <Send className="w-4 h-4" />
            <span>Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}
