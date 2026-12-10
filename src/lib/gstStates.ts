// Mirror of supabase/functions/_shared/gstStates.ts (keep the two in sync).
// GST state codes (first two digits of a GSTIN) — used to decide the place of
// supply and whether tax is CGST+SGST (same state as seller) or IGST.
export const GST_STATES: { code: string; name: string }[] = [
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
];

const norm = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');
const ALIASES: Record<string, string> = {
  newdelhi: '07', nctofdelhi: '07', delhincr: '07', orissa: '21', pondicherry: '34',
  jandk: '01', jk: '01', up: '09', mp: '23', ap: '37', hp: '02', uk: '05', wb: '19', tn: '33',
  hr: '06', gurgaon: '06', gurugram: '06', damananddiu: '26', dadraandnagarhaveli: '26',
};

// Best-effort state code from a free-text state name ("Haryana", "HR", "Gurugram").
export function stateCode(state: string | null | undefined): string {
  const n = norm(state || '');
  if (!n) return '';
  const hit = GST_STATES.find((s) => norm(s.name) === n);
  return hit ? hit.code : ALIASES[n] ?? '';
}

export const stateName = (code: string) => GST_STATES.find((s) => s.code === code)?.name ?? '';
