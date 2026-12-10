import type { Detector } from '../types.js';
import { fromPattern } from './pattern.js';

/**
 * Health details: ICD-10 diagnosis codes and labeled diagnosis and medication text. They rarely
 * identify someone on their own, so detectAll only reports them in paranoid mode.
 */

/** ICD-10-CM: a letter (not U), a digit, a digit or A/B, then an optional dot and up to four characters. */
const ICD10 = String.raw`[A-TV-Z]\d[0-9AB](?:\.[0-9A-Z]{1,4})?`;

/** Dotted codes anywhere ("E11.9", "M54.50", "F32.A"); undotted only after a label ("Dx: E119"). */
export const icd10Code: Detector = fromPattern({
  kind: 'diagnosis',
  confidence: 'certain',
  priority: 66,
  pattern: new RegExp(
    String.raw`(?<![\w.-])[A-TV-Z]\d[0-9AB]\.[0-9A-Z]{1,4}(?![\w.-]|\.\d)` +
      String.raw`|\b(?:ICD(?:-?10(?:-CM)?)?|Dx|Diagnosis\s+Codes?)\s*[:#]?\s*(?<v>${ICD10})(?![\w.-])`,
    'gd',
  ),
});

/** "Diagnosis: Type 2 diabetes", "Dx - hypertension", "Chief Complaint: …", up to the end of the line or a semicolon. */
export const labeledDiagnosis: Detector = fromPattern({
  kind: 'diagnosis',
  confidence: 'certain',
  // Above keyed values (72), whose bare value would stop at the first semicolon.
  priority: 73,
  pattern: /\b(?:Diagnos[ie]s|Dx|Chief\s+Complaint)\s*[:-]\s*(?<v>[A-Za-z][^\r\n;]*?)\s*(?=$|[\r\n;])/gimd,
});

/** "Medications: Lisinopril 10 mg daily; Metformin 500 mg BID", "Rx: …": the whole list, to the end of the line. */
export const labeledMedication: Detector = fromPattern({
  kind: 'medication',
  confidence: 'certain',
  // Above keyed values (72), whose bare value would stop at the first semicolon.
  priority: 73,
  pattern: /\b(?:Medications?|Meds|Rx(?![A-Za-z])|Prescriptions?|Drug)\s*[:-]\s*(?<v>[A-Za-z][^\r\n]*?)\s*(?=$|[\r\n])/gimd,
});
