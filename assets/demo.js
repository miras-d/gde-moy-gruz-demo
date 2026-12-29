// Пример без сервера: поиск и вход работают по готовому списку, остальные кнопки только показывают, где они.
(() => {
  const { base, area } = document.currentScript.dataset;
  const zone = area === 'client' ? '' : `/${area}`;
  const NOTE = 'Это пример для просмотра: изменения не сохраняются. На рабочем сайте кнопка сработает.';
  const realFetch = window.fetch.bind(window);
  let list;
  const cargos = () => (list ??= realFetch(`${base}/assets/cargos.json`).then((response) => response.json()));
  const go = (path) => location.assign(base + path);

  function notice(text) {
    let toast = document.querySelector('[data-toast]');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'toast';
      toast.dataset.toast = '';
      toast.setAttribute('role', 'status');
      toast.append(Object.assign(document.createElement('p'), { textContent: '' }));
      toast.firstChild.dataset.toastText = '';
      document.body.append(toast);
      setTimeout(() => { toast.hidden = true; }, 6000);
    }
    toast.querySelector('[data-toast-text]').textContent = text;
    toast.classList.remove('toast-error');
    toast.hidden = false;
  }

  // Ответы, которые на рабочем сайте даёт сервер.
  window.fetch = async (url, options = {}) => {
    if ((options.method ?? 'GET').toUpperCase() === 'GET') return realFetch(url, options);
    const path = new URL(url, location.href).pathname;
    const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
    if (/\/staff\/questions(\/\d+\/undo)?$/.test(path)) {
      const today = Number(sessionStorage.getItem('questions') ?? 2) + (path.endsWith('/undo') ? -1 : 1);
      sessionStorage.setItem('questions', String(today));
      return reply({ id: 1, today });
    }
    const notify = /\/staff\/cargos\/(\d+)\/notify$/.exec(path);
    if (notify) {
      const cargo = (await cargos()).find((c) => c.id === Number(notify[1]));
      return reply({ marked: Boolean(cargo?.waiting), unmarked: true });
    }
    if (/\/staff\/cargos\/\d+\/price\/sent$/.test(path)) return reply({ marked: true, unmarked: true });
    return reply({ error: NOTE }, 409);
  };

  async function searchStaff(form) {
    const text = form.elements.q.value.trim().toLowerCase();
    const digits = text.replace(/\D/g, '').replace(/^8(?=\d{10}$)/, '7');
    const found = text
      ? (await cargos()).filter((c) => c.number.startsWith(text) || (digits.length >= 4 && c.phone.includes(digits)) || (!digits && c.name.toLowerCase().includes(text))).slice(0, 20)
      : [];
    if (found.length === 1) return go(`${zone}/staff/cargos/${found[0].id}/`);
    document.querySelector('.demo-found')?.remove();
    const block = Object.assign(document.createElement(found.length ? 'ul' : 'p'), { className: `demo-found ${found.length ? 'cargo-list' : 'empty'}` });
    if (!found.length) block.textContent = 'Ничего не нашли. Проверьте номер или последние 4 цифры телефона.';
    for (const cargo of found) {
      const row = Object.assign(document.createElement('li'), { className: 'cargo-row' });
      const link = Object.assign(document.createElement('a'), { className: 'cargo-link', href: `${base}${zone}/staff/cargos/${cargo.id}/` });
      link.append(Object.assign(document.createElement('b'), { textContent: cargo.number }), Object.assign(document.createElement('span'), { textContent: cargo.name }));
      row.append(link);
      block.append(row);
    }
    form.after(block);
    return null;
  }

  async function submit(form) {
    const action = form.getAttribute('action');
    const value = (name) => String(new FormData(form).get(name) ?? '').trim();
    if (action === '/track') {
      const cargo = (await cargos()).find((c) => c.number === value('number') && c.last4 === value('last4').replace(/\D/g, ''));
      return go(cargo ? `${zone}/t/${cargo.token}/` : `${zone}/ne-nashli/`);
    }
    if (action === '/staff/login') {
      const home = { 'sklad primer-sklad': '/sklad/staff/trips/', 'owner primer-owner': '/owner/staff/today/' }[`${value('login').toLowerCase()} ${value('password')}`];
      return home ? go(home) : notice('Неверный логин или пароль. Они написаны ниже.');
    }
    if (action === '/staff/logout') return go('/staff/login/');
    if (action === '/staff/trips' && form.method === 'get') return searchStaff(form);
    return notice(NOTE);
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelector('.search-form')?.append(Object.assign(document.createElement('p'), {
      className: 'field-hint', textContent: area === 'kk' ? 'Мысал үшін: нөмірі 1024, цифрлары 1024' : 'Для примера: номер 1024, цифры 1024',
    }));
  });

  document.addEventListener('submit', (event) => {
    if (event.target.matches('[data-question]')) return;
    event.preventDefault();
    submit(event.target);
  }, true);
})();
