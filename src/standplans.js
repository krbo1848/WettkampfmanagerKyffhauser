// One character per physical lane in the supplied 2026 Standeinteilungen.
// A dash is an empty PDF cell, not a declaration of availability.
const clubs = {
  A: 'Dortmund-Asseln', B: 'Bochum-Werne', C: 'Brockhagen-Steinhagen', D: 'Wulferdingsen',
  E: 'Hörste', F: 'Sportfreunde Hamm', G: 'Bördeschützen', H: 'Hille', K: 'Krentrup',
  L: 'Möllenberg', M: 'Möllbergen', N: 'Nordbögge', O: 'Ostbüren', P: 'Peckeloh',
  R: 'Porta/Holzhausen', S: 'Siegen', T: 'Witten', U: 'Uentrop', V: 'Probsthagen-Vornhagen',
  W: 'Welver', X: 'Werne', Y: 'Uentop', Z: 'Brockhagen',
};

function plan(label, count, times, cells, changeover) {
  const rows = cells.map((line) => Array.from(line, (code) => code === '-' ? '' : clubs[code]));
  return { label, count, times: times.split(' '), rows, changeover };
}

const lg = '09:00 10:00 11:00 12:00 13:00 14:00 15:00 16:00';
const bmKK = '09:00 10:00 11:00 12:30 13:30 14:30';
export const standplans = [
  plan('BM Siegen · 12.09.2026 · 100 m / 50 m', 4,
    '09:00 09:40 10:20 11:00 11:40 12:20 13:00 13:40 14:20 15:00 15:40 16:20 17:00 17:40 18:20', [
      'SSSS', 'SSSS', 'SSSS', 'SSSS', 'SSSS', 'SSSS', 'SSUS', 'UUUS', 'UUUS',
      'KGUU', 'KTTS', 'WWBB', 'BBBB', 'BBBB', 'BB--',
    ], { before: '16:20', text: 'Umbau nach 15:40 Uhr' }),
  plan('BM Gütersloh · 05.09.2026 · LG', 14, lg, [
    'OORRRUUUUWWDDD', 'AAARHHPPPWWDDD', 'BBBVHHHP-WW---', 'BB------------',
    'BB------------', '--------------', '--------------', '--------------',
  ]),
  plan('BM Gütersloh · 06.09.2026 · LG', 14, lg, [
    'HHCCCCCCUUUUNN', 'PECCCCCCUUUUWW', 'EEECCCCCUUUUMW', 'T-------UUUMMM',
    '--------------', '--------------', '--------------', '--------------',
  ]),
  plan('BM Gütersloh · 05.09.2026 · KK/GK', 10, bmKK, [
    'WWWRVHBBB-', 'YYYYHHBBB-', 'SS--HH----', 'SSSSFBKKKK', 'SSSSKKKKKK', 'SSSS--KKKK',
  ], { before: '12:30', text: '12:00 Uhr · Umbau' }),
  plan('BM Gütersloh · 06.09.2026 · KK/GK', 10, bmKK, [
    'HHCCCUUU--', 'MMCC-UUU--', 'MTTXXX-U--', 'XST--BXXX-', 'XST--BXX--', 'X---------',
  ], { before: '12:30', text: '12:00 Uhr · Umbau' }),
  plan('LM Gütersloh · 27.06.2026 · LG', 14, lg, [
    'DDDDPPPRRRVVV-', 'DDDPPPPPRRVOOO', 'HHHHCCPPWWOOOO', 'HHHHWWWWWWOOOO',
    'HHHBBBWWWOOTTT', 'BBBBBBBBBNN---', 'BBBB----------', '--------------',
  ]),
  plan('LM Gütersloh · 28.06.2026 · LG', 14, lg, [
    'CCCCCCCCAAUUUU', 'CCCCCVVVAAUUUU', 'CCCCCVHHHAUUUU', 'WWWWOOOHHAUUUU',
    'WWWWLLLEE-UUUU', 'WCCCCLEEEEUUU-', 'NNN-----------', '--------------',
  ]),
  plan('LM Gütersloh · 27.06.2026 · KK/GK', 10, '09:00 10:00 11:00 12:00 13:00 14:30 15:30 16:10 16:50', [
    'HHHGWWWOCC', 'HHHGRWWOOO', 'HHHRRWWVVV', 'HHBBBNTTTV', 'SSBBB-FFFF',
    'TFFFFSSSSS', 'TTTFSSSSSS', 'FF-SSSSSSS', 'FFF-FF----',
  ], { before: '14:30', text: '14:00 Uhr · Umbau' }),
  plan('LM Gütersloh · 28.06.2026 · KK/GK', 10, '09:00 10:00 11:00 12:00 13:30 14:30 15:30 16:10 16:50', [
    'CCHHHUUUUU', '----OUUUUU', 'LVVTWUUUUU', 'LLVVZXXXUU', 'FFKKSXXXTB',
    'FFKKSXXXTB', 'KKKKSXXXX-', 'KKKKKXXXX-', 'KKKK------',
  ], { before: '13:30', text: '13:00 Uhr · Umbau' }),
];
