import { NAME } from './core/name.js';
const res = await fetch('/api/echo?name=' + encodeURIComponent(NAME), {
  method: 'POST', body: JSON.stringify({ 引号: `"'\\ </script>`, 换行: 'a\nb\u2028c\u2029d', 表情: '🐺' }),
});
document.getElementById('out').textContent = JSON.stringify(await res.json());
