import React, { useEffect, useRef, useState } from 'react';
import { ShieldAlert, MapPin, CheckCircle2, X, Radio, AlertCircle } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { EmergencyEvent } from '../lib/types';

interface SosFlowModalProps {
  isOpen: boolean;
  sourceModule: string;
  countdownSeconds: number;
  activeEvent: EmergencyEvent | null;
  onClose: () => void;
  onEmergencyUpdated: (ev: EmergencyEvent) => void;
  onResolved: () => void;
}

export function SosFlowModal({
  isOpen,
  sourceModule,
  countdownSeconds,
  activeEvent,
  onClose,
  onEmergencyUpdated,
  onResolved,
}: SosFlowModalProps) {
  const [secondsLeft, setSecondsLeft] = useState(countdownSeconds);
  const [dispatching, setDispatching] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<'Permission Required' | 'Location Available' | 'Location Unavailable'>('Permission Required');
  const [error, setError] = useState<string | null>(null);
  const idempotencyRef = useRef<string>('');
  const confirmedRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    confirmedRef.current = false;
    setError(null);
    if (!activeEvent) {
      idempotencyRef.current = `sos_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      setSecondsLeft(Math.max(1, countdownSeconds));
    }
  }, [isOpen, countdownSeconds, activeEvent]);

  useEffect(() => {
    if (!isOpen || activeEvent || dispatching || confirmedRef.current) return;
    if (secondsLeft <= 0) {
      triggerSosDispatch();
      return;
    }
    const timer = window.setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [isOpen, activeEvent, dispatching, secondsLeft]);

  async function captureCurrentPosition(): Promise<{
    latitude: number | null;
    longitude: number | null;
    accuracyMeters: number | null;
  }> {
    if (!('geolocation' in navigator)) {
      setGpsStatus('Location Unavailable');
      return { latitude: null, longitude: null, accuracyMeters: null };
    }

    return new Promise((resolve) => {
      const timeoutId = window.setTimeout(() => {
        setGpsStatus('Location Unavailable');
        resolve({ latitude: null, longitude: null, accuracyMeters: null });
      }, 3500);

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          window.clearTimeout(timeoutId);
          setGpsStatus('Location Available');
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyMeters: pos.coords.accuracy,
          });
        },
        () => {
          window.clearTimeout(timeoutId);
          setGpsStatus('Location Unavailable');
          resolve({ latitude: null, longitude: null, accuracyMeters: null });
        },
        { enableHighAccuracy: true, timeout: 3000, maximumAge: 15000 }
      );
    });
  }

  async function triggerSosDispatch() {
    if (confirmedRef.current || dispatching) return;
    confirmedRef.current = true;
    setDispatching(true);
    setError(null);

    try {
      const coords = await captureCurrentPosition();
      const created = await apiRequest<EmergencyEvent>('/api/shakti/sos', {
        method: 'POST',
        body: JSON.stringify({
          sourceModule,
          idempotencyKey: idempotencyRef.current,
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracyMeters: coords.accuracyMeters,
        }),
      });
      onEmergencyUpdated(created);
    } catch (err) {
      confirmedRef.current = false;
      setError(err instanceof Error ? err.message : 'SOS dispatch failed.');
    } finally {
      setDispatching(false);
    }
  }

  async function handleResolve() {
    if (!activeEvent) return;
    try {
      await apiRequest(`/api/shakti/events/${activeEvent.id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ note: 'Marked safe by user via SOS panel' }),
      });
      onResolved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resolve emergency.');
    }
  }

  async function handleStopSharing() {
    if (!activeEvent) return;
    try {
      await apiRequest(`/api/shakti/events/${activeEvent.id}/stop-sharing`, { method: 'POST' });
      onEmergencyUpdated({ ...activeEvent, sharingActive: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stop live sharing.');
    }
  }

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="bg-white dark:bg-[#132624] border border-[#D97770]/40 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#D97770]/15 text-[#B43D35] dark:text-[#F49D97] flex items-center justify-center">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 id="sos-modal-title" className="font-display text-lg font-bold text-[#123C3A] dark:text-[#DCECE5]">
                {activeEvent ? `Active SOS · ${activeEvent.id}` : 'Confirm SHAKTI Emergency SOS'}
              </h2>
              <p className="text-xs text-[#788783] dark:text-[#96ACA8]">
                Triggered from {sourceModule}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close SOS modal"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#788783] hover:bg-[#F5F2EA] dark:hover:bg-[#19312E]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div role="alert" className="p-3 rounded-lg bg-[#D97770]/15 text-xs text-[#9E352E] dark:text-[#F4B4AF] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!activeEvent ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[#F5F2EA] dark:bg-[#0D1B1A] text-center space-y-2">
              <p className="text-xs font-medium text-[#788783] dark:text-[#96ACA8]">
                {dispatching ? 'Creating emergency event and dispatching alerts...' : 'Automatic activation in'}
              </p>
              <p className="font-mono-tabular text-4xl font-bold text-[#C24139] dark:text-[#F49D97]">
                {dispatching ? '...' : `${secondsLeft}s`}
              </p>
              <p className="text-xs text-[#788783] dark:text-[#96ACA8]">
                Active trusted contacts will be notified via configured SMS and WhatsApp providers with your current GPS link if available.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={dispatching}
                className="py-2.5 px-4 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-sm font-semibold hover:bg-[#F5F2EA] dark:hover:bg-[#19312E]"
              >
                Cancel SOS
              </button>
              <button
                type="button"
                onClick={triggerSosDispatch}
                disabled={dispatching}
                className="py-2.5 px-4 rounded-lg bg-[#C24139] hover:bg-[#A6352E] text-white text-sm font-semibold disabled:opacity-60"
              >
                {dispatching ? 'Activating...' : 'Send SOS Now'}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#F5F2EA] dark:bg-[#0D1B1A] text-xs">
              <div>
                <span className="text-[#788783] dark:text-[#96ACA8]">GPS Status</span>
                <p className="font-semibold mt-0.5 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{activeEvent.locationAvailable ? 'Location Available' : gpsStatus === 'Location Unavailable' ? 'Location Unavailable' : 'Location Unavailable'}</span>
                </p>
              </div>
              <div>
                <span className="text-[#788783] dark:text-[#96ACA8]">Live Sharing</span>
                <p className="font-semibold mt-0.5 flex items-center gap-1">
                  <Radio className="w-3.5 h-3.5" />
                  <span>{activeEvent.sharingActive ? 'Active (Browser Tab)' : 'Stopped'}</span>
                </p>
              </div>
              <div>
                <span className="text-[#788783] dark:text-[#96ACA8]">SMS Provider Status</span>
                <p className="font-semibold mt-0.5">{activeEvent.smsSummaryStatus}</p>
              </div>
              <div>
                <span className="text-[#788783] dark:text-[#96ACA8]">WhatsApp Provider Status</span>
                <p className="font-semibold mt-0.5">{activeEvent.whatsappSummaryStatus}</p>
              </div>
            </div>

            {activeEvent.dispatches.length === 0 ? (
              <p className="text-xs text-[#9C6B19] dark:text-[#E9B96E] p-3 rounded-lg bg-[#E9B96E]/15">
                No active trusted contacts were configured. Add trusted contacts in SHAKTI → Trusted People.
              </p>
            ) : (
              <div className="max-h-56 overflow-y-auto divide-y divide-[#344442]/10 dark:divide-[#24423E] border border-[#344442]/10 dark:border-[#24423E] rounded-lg">
                {activeEvent.dispatches.map((d) => (
                  <div key={d.id} className="p-2.5 text-xs flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">{d.contactName} · {d.channel}</p>
                      <p className="text-[#788783] dark:text-[#96ACA8] font-mono-tabular">{d.recipientPhone}</p>
                      {d.errorMessage && (
                        <p className="text-[#B43D35] dark:text-[#F49D97] mt-0.5">{d.errorMessage}</p>
                      )}
                    </div>
                    <span className="font-semibold whitespace-nowrap">{d.status}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleResolve}
                className="flex-1 py-2.5 px-4 rounded-lg bg-[#123C3A] hover:bg-[#194E4B] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>I'm Safe · Resolve Emergency</span>
              </button>
              {activeEvent.sharingActive && (
                <button
                  type="button"
                  onClick={handleStopSharing}
                  className="py-2.5 px-3.5 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs font-semibold"
                >
                  Stop Live Sharing
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
