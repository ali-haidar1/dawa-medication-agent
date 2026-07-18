// Data contract for Dawa. These shapes mirror the Supabase tables already built.
// The UI is built against these types; Claude wires the real data source into api.ts.

export type Confidence = "high" | "medium" | "low";
export type Setting = "home" | "clinic";
export type MedStatus = "pending" | "confirmed" | "rejected";
export type DoseStatus = "upcoming" | "taken" | "missed" | "skipped";

export interface Medication {
  id: string;
  prescription_id: string;
  name: string | null;          // matched brand name (what we show as the title)
  name_raw: string | null;      // exactly what was written on the paper ("you wrote: …")
  strength: string | null;      // e.g. "500mg"
  form: string | null;          // tablet | capsule | IV | inhaler | …
  route: string | null;         // oral | IV | IM | inhaled | …
  setting: Setting;             // 'clinic' → appointment flow, never daily alarms
  frequency_per_day: number | null; // 1 | 2 | 3 | 4
  timing: string | null;        // morning | evening | morning_evening | with_meals | …
  duration_days: number | null; // 5 | 7 | 10 | 14 | 30 | null(=ongoing)
  confidence: Confidence;       // drives the card color (green/amber/red)
  dictionary_matched: boolean;  // true → "✓ Verified against drug database"
  atc: string | null;           // WHO ATC code, e.g. "L01FA01"
  ingredient: string | null;    // active substance, e.g. "Rituximab - 100mg/10ml"
  molecule: string | null;      // normalized molecule, e.g. "RITUXIMAB" (duplicate detection)
  status: MedStatus;
  // UI-only helper (not a DB column): candidate brands when prescribed by molecule.
  note?: string | null;
}

export interface Prescription {
  id: string;
  created_at: string;
  photo_url: string | null;        // storage path; use getPhotoUrl() for a displayable URL
  doctor_name: string | null;
  doctor_specialty: string | null;
  prescription_date: string | null;
  status: "pending_review" | "confirmed" | "archived";
  medication_count?: number;       // convenience for list views
}

export interface Dose {
  id: string;
  medication_id: string;
  scheduled_at: string;            // ISO timestamp
  status: DoseStatus;
  taken_at: string | null;
  // joined for display:
  med_name?: string;
  strength?: string | null;
}

export interface ExtractionResult {
  prescriptionId: string;
  medications: Medication[];
  warnings: string[];              // includes "Duplicate therapy: …" and strength flags
  document: {
    type: string;
    date: string | null;
    doctor_name: string | null;
    doctor_specialty: string | null;
    overall_legibility: "good" | "fair" | "poor";
  };
}
