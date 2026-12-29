// Скрипты склада и владельца. Все правила проверяет сервер, здесь только удобство.
const csrf = document.querySelector('meta[name="csrf"]')?.content;
const post = async (url, options = {}) => {
  const response = await fetch(url, {
    method: 'POST',
    ...options,
    headers: { Accept: 'application/json', 'X-CSRF-Token': csrf, ...options.headers },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? 'Сайт не смог ответить. Повторите через минуту.');
  return data;
};

/* Сообщение внизу экрана */
const toast = document.querySelector('[data-toast]');
function showToast(text, { undo = null, error = false } = {}) {
  toast.querySelector('[data-toast-text]').textContent = text;
  toast.querySelectorAll('form, [data-undo]').forEach((node) => node.remove());
  toast.classList.toggle('toast-error', error);
  if (undo) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.undo = '';
    button.textContent = 'Отменить';
    button.addEventListener('click', undo, { once: true });
    toast.querySelector('[data-toast-close]').before(button);
  }
  toast.hidden = false;
}
toast?.querySelector('[data-toast-close]').addEventListener('click', () => { toast.hidden = true; });

/* Двойное нажатие не должно отправить форму дважды */
document.addEventListener('submit', (event) => {
  if (event.defaultPrevented) return;
  const buttons = event.target.querySelectorAll('button[type="submit"]');
  setTimeout(() => buttons.forEach((button) => { button.disabled = true; }));
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});

/* «+1 вопрос» */
document.querySelector('[data-question]')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.target.querySelector('button');
  button.disabled = true;
  try {
    const { id, today } = await post('/staff/questions');
    updateCount(today);
    showToast(`Вопрос записан. Сегодня: ${today}`, {
      undo: async () => {
        try {
          const result = await post(`/staff/questions/${id}/undo`);
          updateCount(result.today);
          showToast(`Отменили. Сегодня: ${result.today}`);
        } catch (error) {
          showToast(error.message, { error: true });
        }
      },
    });
  } catch (error) {
    showToast(error.message, { error: true });
  }
  button.disabled = false;
});
const updateCount = (today) => {
  document.querySelectorAll('[data-today-count]').forEach((node) => { node.textContent = today; });
};

/* WhatsApp открылся — отмечаем, что клиенту или водителю написали. Ссылку не задерживаем: отметка уходит следом. */
document.addEventListener('click', async (event) => {
  const link = event.target.closest('a[data-notify]');
  if (!link) return;
  const row = link.closest('.notify-list .cargo-row, .offer');
  // В одном сообщении бывает несколько грузов клиента: отмечаем все.
  const others = link.dataset.with ?? '';
  const title = link.dataset.title ?? `${others ? 'Грузы' : 'Груз'} ${link.dataset.number}`;
  const send = (action) => post(link.dataset.notify, {
    body: new URLSearchParams({ do: action, with: others }), keepalive: true,
  });
  try {
    const { marked } = await send('mark');
    if (!marked) return;
    row?.classList.add('sent');
    showToast(`${title}: отметили, что написали`, {
      undo: async () => {
        try {
          await send('undo');
          row?.classList.remove('sent');
          showToast(`${title}: отметку сняли`);
        } catch (error) {
          showToast(error.message, { error: true });
        }
      },
    });
  } catch (error) {
    showToast(error instanceof TypeError ? 'Нет связи с сайтом: отметка «Написали» не сохранилась.' : error.message, { error: true });
  }
});

/* Вписали, сколько мест не влезло, — значит, этот груз и переносят. */
document.querySelector('[data-move]')?.addEventListener('input', ({ target }) => {
  if (target.name.startsWith('places_')) target.closest('.move-row').querySelector('[type="checkbox"]').checked = true;
});

/* Чаты: новые сообщения появляются сами. Форму ответа не трогаем, чтобы не стереть набранное. */
const live = document.querySelector('[data-live]');
if (live) {
  setInterval(async () => {
    if (document.hidden) return;
    try {
      const response = await fetch(location.pathname);
      if (!response.ok || response.redirected) return;
      const fresh = new DOMParser().parseFromString(await response.text(), 'text/html').querySelector(`[data-live="${live.dataset.live}"]`);
      if (fresh && fresh.innerHTML !== live.innerHTML) live.replaceChildren(...fresh.childNodes);
    } catch { /* связь пропала: попробуем в следующий раз */ }
  }, 15000);
}

/* Выбрали другого клиента — сразу новый разговор, иначе вопрос уйдёт от прежнего. */
document.querySelector('[data-who]')?.addEventListener('change', ({ target }) => target.form.requestSubmit());

document.querySelector('[data-print]')?.addEventListener('click', () => window.print());

/* Даты */
const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const showDate = (date) => `${Number(date.slice(8))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;

/* Новый рейс: города по порядку нажатий */
const tripForm = document.querySelector('[data-new-trip]');
if (tripForm) {
  const order = tripForm.querySelector('[data-order]');
  const chips = tripForm.querySelector('[data-chips]');
  const template = tripForm.querySelector('[data-item]');
  const depart = tripForm.elements.depart_date;
  const chip = (id) => chips.querySelector(`[data-add="${CSS.escape(id)}"]`);

  const fillDates = () => {
    if (!depart.value) return;
    let previous = depart.value;
    for (const item of order.children) {
      const field = item.querySelector('input[type="date"]');
      if (!item.dataset.touched || !field.value) {
        const date = addDays(depart.value, Number(chip(item.dataset.city).dataset.days));
        field.value = date < previous ? previous : date;
      }
      previous = field.value;
    }
  };
  chips.addEventListener('click', (event) => {
    const button = event.target.closest('[data-add]');
    if (!button) return;
    const holder = document.createElement('ol');
    holder.innerHTML = template.innerHTML.replaceAll('__id__', button.dataset.add);
    const item = holder.firstElementChild;
    const name = button.textContent;
    item.querySelector('label').textContent = name;
    item.querySelector('input[type="date"]').setAttribute('aria-label', `Дата прибытия: ${name}`);
    item.querySelector('[data-remove]').setAttribute('aria-label', `Убрать город ${name}`);
    order.append(item);
    button.hidden = true;
    fillDates();
  });
  order.addEventListener('click', (event) => {
    if (!event.target.closest('[data-remove]')) return;
    const item = event.target.closest('li');
    chip(item.dataset.city).hidden = false;
    item.remove();
    fillDates();
  });
  order.addEventListener('change', (event) => {
    event.target.closest('li').dataset.touched = '1';
    fillDates();
  });
  depart.addEventListener('change', fillDates);
  for (const item of order.children) if (item.querySelector('input[type="date"]').value) item.dataset.touched = '1';
}

/* Задержка: показать, как сдвинутся следующие города */
const delayForm = document.querySelector('[data-delay]');
if (delayForm) {
  const date = delayForm.elements.date;
  const shift = delayForm.querySelector('[data-shift]');
  const update = () => {
    if (!shift) return;
    shift.hidden = !date.value;
    if (!date.value) return;
    const days = Math.round((Date.parse(date.value) - Date.parse(date.dataset.eta)) / 86400000);
    shift.querySelectorAll('[data-stop]').forEach((item) => {
      item.querySelector('b').textContent = showDate(addDays(item.dataset.stop, days));
    });
  };
  date.addEventListener('input', update);
  update();
}

/* Состав цены: суммы видно сразу. При сохранении сервер считает их заново */
const linesBox = document.querySelector('[data-lines]');
if (linesBox) {
  const list = linesBox.querySelector('[data-line-list]');
  const totalRow = linesBox.querySelector('[data-line-total]');
  const { price, places } = linesBox.closest('form').elements;
  const hint = document.querySelector('#n-price.field-hint');
  const field = (item, name) => item.querySelector(`[name="line_${name}"]`);
  const chip = (kind) => linesBox.querySelector(`[data-line-add="${kind}"]`);
  const digits = (value) => String(value).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
  const money = (value) => `${value < 0 ? '−' : ''}${digits(Math.abs(value))}\u00a0₸`;
  const toTenge = (value) => (value < 0 ? -1 : 1) * Math.round(Math.abs(value) / 1000);

  // Количество — в тысячных долях, чтобы считать целыми числами.
  const readQty = (text) => {
    const clean = text.replace(/\s/g, '').replace(',', '.');
    return /^\d{1,6}(\.\d{1,3})?$/.test(clean) ? Math.round(Number(clean) * 1000) : 0;
  };
  const readRate = (text) => {
    const clean = text.replace(/\s/g, '').replace(/(₸|тенге|тнг|тг|kzt)\.?$/i, '');
    const plain = /^\d{1,3}([.,]\d{3})+$/.test(clean) ? clean.replace(/[.,]/g, '') : clean.replace(/[.,]0{1,2}$/, '');
    return /^\d+$/.test(plain) ? Number(plain) : 0;
  };

  const update = () => {
    const items = [...list.children];
    let exact = 0;
    let shown = 0;
    for (const item of items) {
      const sum = (item.dataset.line === 'discount' ? -1 : 1) * readQty(field(item, 'qty').value) * readRate(field(item, 'rate').value);
      item.querySelector('[data-line-sum]').textContent = sum ? money(toTenge(sum)) : '';
      exact += sum;
      shown += toTenge(sum);
    }
    const total = toTenge(exact);
    const rest = total - shown;
    totalRow.hidden = !items.length;
    totalRow.querySelector('b').textContent = money(total);
    totalRow.querySelector('[data-line-rounding]').textContent = rest ? `, округление ${money(rest)}` : '';
    if (items.length) price.value = total > 0 ? digits(total) : '';
    price.readOnly = items.length > 0;
    if (hint) hint.textContent = items.length ? 'Сумму считает сайт по строкам ниже. Чтобы вписать её самому, уберите строки' : price.dataset.hint;
  };

  linesBox.querySelector('[data-line-chips]').addEventListener('click', (event) => {
    const button = event.target.closest('[data-line-add]');
    if (!button) return;
    const kind = button.dataset.lineAdd;
    const item = linesBox.querySelector(`[data-line-new="${kind}"]`).content.firstElementChild.cloneNode(true);
    if (kind === 'place' && places) field(item, 'qty').value = places.value;
    list.append(item);
    button.hidden = kind !== 'other';
    update();
    [...item.querySelectorAll('input:not([type="hidden"])')].find((node) => !node.value)?.focus();
  });
  list.addEventListener('click', (event) => {
    if (!event.target.closest('[data-line-remove]')) return;
    const item = event.target.closest('li');
    chip(item.dataset.line).hidden = false;
    item.remove();
    update();
    chip(item.dataset.line).focus();
  });
  list.addEventListener('input', update);
  if (list.children.length) update();
}

/* Загрузка файла */
const upload = document.querySelector('[data-upload]');
if (upload) {
  const label = document.querySelector('[data-upload-label]');
  const box = document.querySelector('[data-upload-error]');
  const fail = (text) => {
    box.querySelector('p').textContent = text;
    box.hidden = false;
    label.textContent = 'Выбрать другой файл';
    label.classList.remove('busy');
    upload.disabled = false;
    upload.value = '';
  };
  upload.addEventListener('change', async () => {
    const [file] = upload.files;
    if (!file) return;
    box.hidden = true;
    if (file.size > 2 * 1024 * 1024) return fail('Файл больше 2 МБ. Разделите список на две части и загрузите их по очереди.');
    label.textContent = 'Читаем файл…';
    label.classList.add('busy');
    upload.disabled = true;
    try {
      const { location: next } = await post(upload.dataset.upload, {
        body: file,
        headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) },
      });
      location.assign(next);
    } catch (error) {
      fail(error instanceof TypeError ? 'Нет связи с сайтом. Проверьте интернет и выберите файл снова.' : error.message);
    }
  });
}

/* Графики по дням: значение дня по нажатию, наведению и стрелками */
const chart = document.querySelector('[data-chart]');
if (chart) {
  const readout = chart.querySelector('[data-readout]');
  const plot = chart.querySelector('.chart-plot');
  const hits = [...plot.querySelectorAll('[data-hit]')];
  // Вопросы читают с последнего дня, прогноз денег — с сегодняшнего.
  let current = 'fromStart' in chart.dataset ? -1 : hits.length;
  const show = (index) => {
    current = Math.max(0, Math.min(hits.length - 1, index));
    plot.querySelector('.chart-bar.on')?.classList.remove('on');
    plot.querySelector(`[data-bar="${current}"]`)?.classList.add('on');
    readout.textContent = hits[current].dataset.text;
    readout.classList.add('on');
  };
  const byPointer = (event) => {
    const hit = event.target.closest('[data-hit]');
    if (hit) show(Number(hit.dataset.hit));
  };
  plot.addEventListener('pointermove', byPointer);
  plot.addEventListener('pointerdown', byPointer);
  plot.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    show(current + (event.key === 'ArrowLeft' ? -1 : 1));
  });
}
