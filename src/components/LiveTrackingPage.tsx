import React, { useEffect, useState } from 'react';
import { MapPin, RefreshCw, ShieldAlert, Clock, ExternalLink, AlertTriangle } from 'lucide-react';

interface LiveTrackingData {
  emergencyId: string;
  personName: string;
  emergencyStatus: 'Active' | 'Resolved' | 'Cancelled';
  sharingActive: boolean;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  mapsUrl: string | null;
  lastUpdatedAt: string | null;
  isStale: boolean;
  triggeredAt: string;
  resolvedAt: string | null;
  expiresAt: string;
}

export function LiveTrackingPage({ token, onBackHome }: { token: string; onBackHome: () => void }) {
  const [data, setData] = useState<LiveTrackingData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function fetchStatus() {
    try {
      const resp = await fetch(`/api/track/${encodeURIComponent(token)}`);
      const json = await resp.json();
      if (!resp.ok) {
        setError(json.error || 'Unable to access this tracking session.');
        setData(null);
      } else {
        setData(json as LiveTrackingData);
        setError(null);
      }
    } catch {
      setError('Network error while checking live location.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchStatus();
    const timer = window.setInterval(fetchStatus, 10_000);
    return () => window.clearInterval(timer);
  }, [token]);

  return (
    <div className="min-h-screen bg-[#F5F2EA] dark:bg-[#0D1B1A] text-[#344442] dark:text-[#E8EFED] p-4 sm:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <header className="flex items-center justify-between gap-4 border-b border-[#344442]/15 dark:border-[#24423E] pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-[#D97770]" />
            <h1 className="font-display text-xl font-semibold text-[#123C3A] dark:text-[#DCECE5]">
              PULSEORA Live Emergency Tracking
            </h1>
          </div>
          <button
            type="button"
            onClick={onBackHome}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-white dark:bg-[#132624]"
          >
            Open PULSEORA
          </button>
        </header>

        {loading && (
          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-8 text-sm text-[#788783]">
            Verifying secure tracking token...
          </div>
        )}

        {error && (
          <div role="alert" className="bg-white dark:bg-[#132624] rounded-xl border border-[#D97770]/40 p-6 space-y-3">
            <div className="flex items-center gap-2 text-[#B43D35] dark:text-[#F4B4AF] font-semibold">
              <AlertTriangle className="w-5 h-5" />
              <span>Tracking Access Unavailable</span>
            </div>
            <p className="text-sm">{error}</p>
          </div>
        )}

        {data && (
          <div className="space-y-5">
            <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-[#788783] dark:text-[#96ACA8] font-mono-tabular">
                    Emergency ID: {data.emergencyId}
                  </p>
                  <h2 className="font-display text-2xl font-semibold text-[#123C3A] dark:text-[#DCECE5] mt-1">
                    {data.personName}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={fetchStatus}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#123C3A] text-white flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh Now</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#344442]/10 dark:border-[#24423E] text-sm">
                <div>
                  <p className="text-xs text-[#788783] dark:text-[#96ACA8]">Emergency Status</p>
                  <p className={`font-semibold mt-0.5 ${data.emergencyStatus === 'Active' ? 'text-[#C24139] dark:text-[#F49D97]' : 'text-[#123C3A] dark:text-[#DCECE5]'}`}>
                    {data.emergencyStatus}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#788783] dark:text-[#96ACA8]">Live Sharing</p>
                  <p className="font-semibold mt-0.5">
                    {!data.sharingActive
                      ? 'Stopped by User'
                      : data.isStale
                        ? 'Location Stale (Waiting for browser update)'
                        : 'Active Updates'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#788783] dark:text-[#96ACA8]">Last Location Update</p>
                  <p className="font-mono-tabular text-xs mt-1">
                    {data.lastUpdatedAt ? new Date(data.lastUpdatedAt).toLocaleString() : 'No GPS coordinates captured'}
                  </p>
                </div>
              </div>

              {data.isStale && data.sharingActive && (
                <div className="p-3 rounded-lg bg-[#E9B96E]/20 border border-[#E9B96E]/50 text-xs flex items-start gap-2">
                  <Clock className="w-4 h-4 text-[#9C6B19] dark:text-[#E9B96E] shrink-0 mt-0.5" />
                  <p>
                    Location has not updated recently. Mobile browsers may pause GPS updates when the screen is locked or backgrounded. Contact {data.personName} directly by phone.
                  </p>
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <h3 className="font-display text-base font-semibold flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#123C3A] dark:text-[#DCECE5]" />
                  <span>Current / Last-Known Location</span>
                </h3>
                {data.mapsUrl && (
                  <a
                    href={data.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-lg bg-[#123C3A] text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <span>Open in Google Maps</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              {data.latitude !== null && data.longitude !== null ? (
                <div className="space-y-3">
                  <div className="text-xs font-mono-tabular text-[#788783] dark:text-[#96ACA8] flex flex-wrap gap-4">
                    <span>Latitude: {data.latitude.toFixed(6)}</span>
                    <span>Longitude: {data.longitude.toFixed(6)}</span>
                    {data.accuracyMeters !== null && (
                      <span>Accuracy: ±{Math.round(data.accuracyMeters)}m</span>
                    )}
                  </div>
                  <div className="rounded-lg overflow-hidden border border-[#344442]/15 dark:border-[#24423E] h-72 bg-[#DCECE5]/30 dark:bg-[#0D1B1A]">
                    <iframe
                      title="Emergency Location Map"
                      className="w-full h-full border-0"
                      src={`https://www.openstreetmap.org/export/embed.html?bbox=${data.longitude - 0.008},${data.latitude - 0.008},${data.longitude + 0.008},${data.latitude + 0.008}&layer=mapnik&marker=${data.latitude},${data.longitude}`}
                    />
                  </div>
                </div>
              ) : (
                <div className="p-6 rounded-lg bg-[#F5F2EA] dark:bg-[#0D1B1A] text-sm">
                  GPS location was unavailable when this SOS was triggered. Please call {data.personName} immediately.
                </div>
              )}

              <div className="pt-3 border-t border-[#344442]/10 dark:border-[#24423E] text-xs text-[#788783] dark:text-[#96ACA8] flex flex-wrap justify-between gap-2">
                <span>Contact Instructions: Call {data.personName} immediately and verify their safety before closing.</span>
                <span className="font-mono-tabular">Link expires: {new Date(data.expiresAt).toLocaleString()}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
