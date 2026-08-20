import {
  CANDIDATES,
  REQUIREMENTS,
  categoryScore,
  matchLabelFromOverall,
  overallScore,
} from '../prisma/fixtures/northstar';

const expectedBand = (index: number): string => {
  if (index < 6) return 'strong(90+)';
  if (index < 13) return 'good(80-89)';
  if (index < 18) return 'potential(70-79)';
  return 'review(<70)';
};

let allOk = true;
for (const [i, c] of CANDIDATES.entries()) {
  const overall = overallScore(c.results);
  const label = matchLabelFromOverall(overall);
  const skills = Math.round(categoryScore(c.results, 'skills') * 100) / 100;
  const experience = Math.round(categoryScore(c.results, 'experience') * 100) / 100;
  const seniority = Math.round(categoryScore(c.results, 'seniority') * 100) / 100;
  const domain = Math.round(categoryScore(c.results, 'domain') * 100) / 100;
  const education = Math.round(categoryScore(c.results, 'education') * 100) / 100;
  const preferred = Math.round(categoryScore(c.results, 'preferred') * 100) / 100;
  const band = expectedBand(i);
  const ok =
    (band === 'strong(90+)' && overall >= 90) ||
    (band === 'good(80-89)' && overall >= 80 && overall < 90) ||
    (band === 'potential(70-79)' && overall >= 70 && overall < 80) ||
    (band === 'review(<70)' && overall < 70);
  if (!ok) allOk = false;
  console.log(
    `${ok ? 'OK ' : 'BAD'} #${i + 1} ${c.fullName.padEnd(18)} overall=${overall.toFixed(2).padStart(6)} label=${label.padEnd(16)} band=${band}  [sk=${skills} ex=${experience} sn=${seniority} dm=${domain} ed=${education} pf=${preferred}]`,
  );
}

// Sanity: every candidate has a result for every requirement slug.
const slugs = REQUIREMENTS.map((r) => r.slug);
for (const c of CANDIDATES) {
  for (const s of slugs) {
    if (c.results[s] === undefined) {
      console.log(`MISSING result ${s} for ${c.fullName}`);
      allOk = false;
    }
  }
}

console.log(`\nCandidates: ${CANDIDATES.length}`);
console.log(`Requirements: ${REQUIREMENTS.length}`);
console.log(allOk ? 'ALL BANDS OK' : 'SOME BANDS OFF — needs tuning');
process.exit(allOk ? 0 : 1);
