import { initialDemo, parseTime } from '../src/demo.js';
import { kyffhaeuserTemplates } from '../src/kyffhaeuser-rules.js';
import { standplans } from '../src/standplans.js';

// Personal test entries, independent of the historical club allocations.
export function siegenDemo() {
  const demo = structuredClone(initialDemo);
  const plan = standplans.find(({ label }) => label.startsWith('BM Siegen'));
  demo.config.event = {
    title: 'Bundesmeisterschaft Siegen 2026',
    place: 'KuS Siegen, In der Heinbach 3, 57072 Siegen',
    date: '2026-09-12',
  };
  demo.config.disciplines = ['gk-l2', 'gk-l3', 'gk-l4'].map((id) => ({
    ...kyffhaeuserTemplates.find((rule) => rule.id === id),
    fee: 1400, duration: 40,
    ...(id === 'gk-l4' ? { range: '50 m', firstLane: 4, capacity: 1 } : { range: '100 m', firstLane: 1, capacity: 3 }),
  }));
  demo.config.slots = demo.config.disciplines.flatMap(({ id }) => plan.times.map((time) => ({
    id: `${id}-${time.replace(':', '')}`, disciplineId: id, minutes: parseTime(time), occupied: [],
  })));
  demo.members.push(
    { ...demo.members[0], number: '1003', name: 'Lea Muster', birthDate: '1994-01-01' },
    { ...demo.members[0], number: '1004', name: 'Tom Muster', birthDate: '1990-01-01', division: 'm' },
  );
  return demo;
}
