const toggle = document.getElementById('theme');
let theme;
try { theme = localStorage.getItem('kyff-theme'); } catch { /* Systemdarstellung verwenden. */ }

function display(value) {
  const dark = value === 'dark' || (value !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  toggle.textContent = dark ? 'Hellmodus' : 'Dunkelmodus';
}

display(theme);
toggle.hidden = false;
toggle.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  display(next);
  try { localStorage.setItem('kyff-theme', next); } catch { /* Nur in diesem Tab. */ }
});

for (const section of document.querySelectorAll('main > section')) {
  const link = document.createElement('a');
  link.href = '#inhalt';
  link.textContent = '↑ Zum Inhalt';
  section.append(link);
}
