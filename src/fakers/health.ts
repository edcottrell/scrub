import type { Faker } from '@faker-js/faker';
import { charSourceFrom, fakeByShape, matchCase } from './shape.js';

const CONDITIONS = [
  'Seasonal allergic rhinitis', 'Acute bronchitis', 'Sprain of left ankle', 'Low back pain', 'Migraine without aura',
  'Essential hypertension', 'Plantar fasciitis', 'Tension-type headache', 'Contact dermatitis', 'Acute sinusitis',
  'Gastroesophageal reflux disease', 'Iron deficiency anemia', 'Osteoarthritis of knee', 'Insomnia', 'Vitamin D deficiency',
];
const MEDICATIONS = [
  'Amoxicillin', 'Lisinopril', 'Atorvastatin', 'Metformin', 'Omeprazole', 'Cetirizine', 'Ibuprofen', 'Levothyroxine',
  'Amlodipine', 'Sertraline', 'Fluticasone', 'Montelukast', 'Losartan', 'Gabapentin', 'Prednisone',
];

/** ICD-10 codes keep their letter/digit pattern; free-text diagnoses become a different common condition. */
export function fakeDiagnosis(original: string, faker: Faker): string {
  if (/^[A-Z]\d[0-9AB](?:\.?[0-9A-Z]{1,4})?$/.test(original)) return fakeByShape(original, charSourceFrom(faker)).replace(/^U/, 'R');
  return matchCase(original, faker.helpers.arrayElement(CONDITIONS));
}

/** Dose, form and direction words that stay as they are. */
const DOSING_WORDS = new Set([
  'daily', 'twice', 'three', 'times', 'tablet', 'tablets', 'capsule', 'capsules', 'orally', 'needed', 'morning',
  'evening', 'night', 'bedtime', 'injection', 'inhaler', 'solution', 'cream', 'ointment', 'drops', 'every', 'hours',
  'weekly', 'monthly', 'with', 'without', 'meals', 'before', 'after', 'units', 'patch', 'spray', 'chewable',
  'extended', 'release', 'delayed', 'until', 'finished', 'other',
]);

/**
 * Swaps each drug name (a word of 5+ letters that isn't a dosing word) for a common medication and
 * gives doses new numbers, keeping units and directions:
 * "Lisinopril 10 mg daily; Metformin 500 mg BID" → "Losartan 40 mg daily; Cetirizine 300 mg BID".
 */
export function fakeMedication(original: string, faker: Faker): string {
  return original
    .replace(/\b[A-Za-z][a-z]{4,}\b/g, (word) => (DOSING_WORDS.has(word.toLowerCase()) ? word : matchCase(word, faker.helpers.arrayElement(MEDICATIONS))))
    .replace(/\d+(?:\.\d+)?/g, (n) => fakeByShape(n, charSourceFrom(faker)));
}
