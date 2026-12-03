export type UserRole = 'patient' | 'caregiver' | 'family' | 'doctor' | 'admin';

export type NavModuleId =
  | 'overview'
  | 'womencare'
  | 'shakti'
  | 'eldercare'
  | 'watch'
  | 'cyclesense'
  | 'mindcare'
  | 'ai-companion'
  | 'reports'
  | 'family'
  | 'doctor'
  | 'emergency-centre'
  | 'notifications'
  | 'settings';

export type DeliveryStatus =
  | 'Not Configured'
  | 'Pending'
  | 'Submitted'
  | 'Sent'
  | 'Delivered'
  | 'Failed'
  | 'Unknown';

export type SupportedLanguage = 'auto' | 'en' | 'kn' | 'hi';

export type WatchConnectionStatus =
  | 'Connected'
  | 'Connecting'
  | 'Not Connected'
  | 'Permission Required'
  | 'Syncing'
  | 'Device Error';

export interface UserSessionInfo {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  preferredLanguage: 'en' | 'kn' | 'hi';
  theme: 'light' | 'dark';
}

export interface UserProfile {
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  gender: string;
  bloodGroup: string;
  allergies: string;
  medicalConditions: string;
  emergencyNotes: string;
  preferredLanguage: 'en' | 'kn' | 'hi';
  theme: 'light' | 'dark';
  accessibilityLargeText: boolean;
  accessibilityHighContrast: boolean;
  sosCountdownSeconds: number;
  photoDataUrl: string;
  notificationPreferences: {
    emergencySms: boolean;
    emergencyWhatsapp: boolean;
    medicineReminders: boolean;
    cycleReminders: boolean;
    wellnessReminders: boolean;
    familyAlerts: boolean;
  };
}

export interface TrustedContact {
  id: string;
  userId: string;
  fullName: string;
  countryCode: string;
  mobileNumber: string;
  whatsappNumber: string;
  relationship: string;
  priorityOrder: number;
  preferredMethod: 'SMS' | 'WhatsApp' | 'Both';
  isActive: boolean;
  verified: boolean;
  consentGiven: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface DispatchLogEntry {
  id: string;
  emergencyId: string;
  contactId: string;
  contactName: string;
  recipientPhone: string;
  channel: 'SMS' | 'WhatsApp';
  provider: string;
  providerMessageId: string | null;
  status: DeliveryStatus;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmergencyLocationPoint {
  id: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  capturedAt: string;
}

export interface EmergencyEvent {
  id: string;
  userId: string;
  sourceModule: string;
  status: 'Active' | 'Cancelled' | 'Resolved';
  initialLatitude: number | null;
  initialLongitude: number | null;
  locationAvailable: boolean;
  mapsUrl: string | null;
  trackingToken: string | null;
  trackingUrl: string | null;
  sharingActive: boolean;
  lastLocationAt: string | null;
  triggeredAt: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
  smsSummaryStatus: DeliveryStatus;
  whatsappSummaryStatus: DeliveryStatus;
  dispatches: DispatchLogEntry[];
  locations?: EmergencyLocationPoint[];
}

export interface SafePassageJourney {
  id: string;
  userId: string;
  destination: string;
  expectedArrivalAt: string;
  shareWithContacts: boolean;
  status: 'Active' | 'Safe' | 'Help Requested' | 'Callback Requested' | 'Cancelled' | 'Overdue';
  notes: string;
  startedAt: string;
  checkedInAt: string | null;
  escalatedAt: string | null;
}

export interface MedicineSchedule {
  id: string;
  userId: string;
  profileLabel: string;
  medicineName: string;
  dosage: string;
  scheduleTime: string;
  frequency: string;
  startDate: string;
  endDate: string;
  prescribingDoctor: string;
  instructions: string;
  isActive: boolean;
  createdAt: string;
}

export interface MedicineLog {
  id: string;
  scheduleId: string;
  medicineName: string;
  dosage: string;
  status: 'Taken' | 'Skipped' | 'Missed';
  loggedAt: string;
  note: string;
}

export interface HealthMeasurement {
  id: string;
  userId: string;
  metricType: 'heart_rate' | 'spo2' | 'temperature' | 'steps' | 'sleep_hours' | 'stress' | 'blood_pressure';
  valueNumber: number | null;
  valueText: string;
  unit: string;
  source: 'watch_ble' | 'manual' | 'eldercare';
  recordedAt: string;
}

export interface WearableDevice {
  id: string;
  userId: string;
  deviceName: string;
  deviceType: string;
  connectionStatus: WatchConnectionStatus;
  batteryLevel: number | null;
  watchFace: 'Classic Digital' | 'Health Monitor' | 'Activity Tracker' | 'Emergency Watch Face';
  enabledWidgets: string[];
  sosShortcutEnabled: boolean;
  notificationsEnabled: boolean;
  lastSyncedAt: string | null;
}

export interface CycleRecord {
  id: string;
  userId: string;
  startDate: string;
  endDate: string | null;
  symptoms: string[];
  mood: string;
  flowIntensity: 'Light' | 'Moderate' | 'Heavy' | 'Spotting';
  notes: string;
  createdAt: string;
}

export interface CycleEstimate {
  hasEnoughData: boolean;
  averageCycleLengthDays: number | null;
  averagePeriodDurationDays: number | null;
  estimatedNextPeriodStart: string | null;
  estimatedWindowRange: string | null;
  currentEstimatedPhase: string;
  uncertaintyNote: string;
}

export interface MoodRecord {
  id: string;
  userId: string;
  moodLabel: string;
  moodScore: number;
  journalTitle: string;
  journalEntry: string;
  isPrivate: boolean;
  recordedAt: string;
}

export interface FamilyConnection {
  id: string;
  userId: string;
  memberName: string;
  memberEmail: string;
  relationship: string;
  status: 'Pending' | 'Accepted' | 'Rejected' | 'Revoked';
  permissions: {
    healthSummary: boolean;
    medicineAdherence: boolean;
    emergencyAlerts: boolean;
    sharedReports: boolean;
    cycleData: boolean;
  };
  createdAt: string;
}

export interface DoctorConnection {
  id: string;
  userId: string;
  doctorName: string;
  specialty: string;
  clinicName: string;
  registrationNumber: string;
  verificationStatus: 'Unverified' | 'User-Provided' | 'Verified';
  consentStatus: 'Pending' | 'Granted' | 'Revoked';
  sharedReportIds: string[];
  doctorNotes: string;
  nextAppointmentAt: string | null;
  createdAt: string;
}

export interface HealthReport {
  id: string;
  userId: string;
  reportType: 'Daily' | 'Weekly' | 'Monthly' | 'Custom';
  startDate: string;
  endDate: string;
  summaryText: string;
  metricsSnapshot: Record<string, unknown>;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  category:
    | 'Emergency'
    | 'SMS'
    | 'WhatsApp'
    | 'Medicine'
    | 'Health'
    | 'Smartwatch'
    | 'SHAKTI'
    | 'Safe Passage'
    | 'CycleSense'
    | 'Wellness'
    | 'Reports'
    | 'Family'
    | 'Doctor';
  title: string;
  message: string;
  deliveryChannel: 'In-App' | 'SMS' | 'WhatsApp';
  deliveryStatus: string;
  isRead: boolean;
  createdAt: string;
}

export interface IntegrationStatuses {
  gemini: { configured: boolean; model: string; status: 'Connected' | 'Not Configured' | 'API Error' };
  sms: { configured: boolean; provider: string | null; status: DeliveryStatus };
  whatsapp: { configured: boolean; provider: string | null; status: DeliveryStatus };
  tts: { provider: string; configured: boolean };
  stt: { provider: string; configured: boolean };
  database: { engine: string; status: 'Connected' };
}
