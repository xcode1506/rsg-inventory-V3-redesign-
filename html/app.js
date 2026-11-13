const RES = (typeof GetParentResourceName === 'function') ? GetParentResourceName() : 'rsg-inventory';
const $ = (id) => document.getElementById(id);

let labels = {};
const L = (key, fallback) => labels[key] || fallback;

function applyLabels() {
    document.querySelectorAll('[data-l]').forEach((el) => {
        if (labels[el.dataset.l]) el.textContent = labels[el.dataset.l];
    });
    document.querySelectorAll('[data-l-title]').forEach((el) => {
        if (labels[el.dataset.lTitle]) el.title = labels[el.dataset.lTitle];
    });
}

const state = {
    open: false,
    imagePath: `nui://${RES}/html/images/`,
    hotbarSlots: 5,
    player: null,
    other: null,
    drag: null,
    info: null, // { key, slot, item } currently shown in the centre card
};

/* ------------------------------------------------------------------ stages */
// satchel saja -> detail muncul di samping -> ground muncul, lalu semuanya ke tengah
let stage = 'satchel';
// ground bawaan saat tidak ada container nyata di dekat pemain
const isSyntheticGround = (o) => !!o && o.type === 'drop' && o.id === 'newdrop';

function setStage(next, force) {
    if (!force && (stage === next || stage === 'full')) return;
    stage = next;
    const app = $('app');
    app.classList.remove('stage-satchel', 'stage-inspect', 'stage-full');
    app.classList.add('stage-' + next);
}

// true kalau kursor sudah keluar dari area satchel + panel detail
function dragLeftSatchel(x, y) {
    const a = $('panel-player').getBoundingClientRect();
    const b = $('info').getBoundingClientRect();
    const pad = 8;
    return x < Math.min(a.left, b.left) - pad || x > Math.max(a.right, b.right) + pad
        || y < Math.min(a.top, b.top) - pad || y > Math.max(a.bottom, b.bottom) + pad;
}

function post(name, data = {}) {
    return fetch(`https://${RES}/${name}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify(data),
    }).catch(() => {});
}

// Lua tables may arrive as arrays (with nulls) or objects keyed by slot
function bySlot(items) {
    const map = {};
    if (!items) return map;
    Object.values(items).forEach((it) => { if (it && it.slot) map[it.slot] = it; });
    return map;
}

function totalWeight(map) {
    return Object.values(map).reduce((w, it) => w + (it.weight || 0) * (it.amount || 0), 0);
}

const kg = (g) => (g / 1000).toFixed(1);
const imgSrc = (it) => state.imagePath + (it.image || `${it.name}.png`);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ------------------------------------------------------------------ render */
// long stash / shop names shrink instead of being cut off with an ellipsis
function fitTitle(el, max, min) {
    el.style.fontSize = '';
    let size = max;
    while (el.scrollWidth > el.clientWidth && size > min) {
        size -= 1;
        el.style.fontSize = size + 'px';
    }
}

function setWeight(prefix, inv) {
    const used = totalWeight(inv.map);
    const pct = inv.maxWeight > 0 ? Math.min(100, (used / inv.maxWeight) * 100) : 0;
    $(prefix + '-weight').textContent = kg(used);
    $(prefix + '-max').textContent = kg(inv.maxWeight || 0);
    const bar = $(prefix + '-bar');
    bar.style.width = pct + '%';
    bar.className = 'fill ' + (pct < 70 ? 'stat-good' : pct < 90 ? 'stat-warn' : 'stat-bad');
}

function slotEl(invKey, slot, item, showKey) {
    const el = document.createElement('div');
    el.className = 'slot' + (item ? ' filled' : '') + (showKey ? ' hot' : '');
    el.dataset.inv = invKey;
    el.dataset.slot = slot;
    let html = showKey ? `<div class="key">${slot}</div>` : '';
    if (item) {
        html += `<img src="${esc(imgSrc(item))}" onerror="this.style.visibility='hidden'">`;
        const isShop = invKey === 'other' && state.other && state.other.type === 'shop';
        const hasPrice = isShop && item.price !== undefined;
        if (hasPrice) html += `<div class="price">$${Number(item.price).toFixed(2)}</div>`;
        if (item.amount > 1) html += `<div class="qty${hasPrice ? ' small' : ''}">${item.amount}</div>`;
        const q = item.info && typeof item.info.quality === 'number' ? item.info.quality : null;
        if (q !== null) {
            const cls = q > 60 ? 'stat-good' : q > 25 ? 'stat-warn' : 'stat-bad';
            html += `<div class="quality ${cls}" style="width:calc((100% - 10px) * ${Math.max(0, Math.min(100, q)) / 100})"></div>`;
        }
        html += `<div class="name">${esc(item.label)}</div>`;
    }
    el.innerHTML = html;
    return el;
}

/* ------------------------------------------------------------------ category filter */
const filters = { player: 'all', other: 'all' };
let categoryLabels = {};

const categoryOf = (item) => item.category || 'misc';

// category -> icon file in html/assets/icons
const CATEGORY_ICONS = {
    all: 'all',
    ammo: 'ammo',
    weapon: 'ammo',
    weapons: 'ammo',
    consumable: 'consumable',
    drink: 'consumable',
    drinks: 'consumable',
    food: 'food',
    medical: 'medical',
    document: 'document',
    documents: 'document',
    paper: 'document',
    resource: 'resource',
    resources: 'resource',
    material: 'resource',
    materials: 'resource',
    tools: 'resource',
    misc: 'misc',
    other: 'misc',
};

const iconName = (cat) => CATEGORY_ICONS[String(cat).toLowerCase()] || 'misc';
const iconClass = (cat) => `ico ico-${iconName(cat)}`;

function categoryLabel(cat) {
    if (cat === 'all') return L('ui_all', 'All');
    if (cat === 'misc') return L('ui_misc', 'Misc');
    return categoryLabels[cat] || String(cat).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function renderFilters(invKey) {
    const inv = state[invKey];
    const bar = $(`filter-${invKey}`);
    const cats = [...new Set(Object.values(inv.map).map(categoryOf))].sort();
    // reset a filter whose category no longer exists in this inventory
    if (filters[invKey] !== 'all' && !cats.includes(filters[invKey])) filters[invKey] = 'all';
    bar.classList.toggle('hidden', cats.length < 2);
    bar.innerHTML = ['all', ...cats].map((c) =>
        `<button class="chip${filters[invKey] === c ? ' active' : ''}" data-filter="${esc(c)}" data-inv="${invKey}">` +
        `<span class="${iconClass(c)}"></span>${esc(categoryLabel(c))}</button>`
    ).join('');
}

function renderGrid(invKey) {
    const inv = state[invKey];
    const grid = $(`grid-${invKey}`);
    grid.innerHTML = '';
    if (!inv) return;
    renderFilters(invKey);
    const f = filters[invKey];
    let shown = 0;
    for (let s = 1; s <= inv.slots; s++) {
        const item = inv.map[s];
        // filtered view: only matching items (empty slots hidden)
        if (f !== 'all' && (!item || categoryOf(item) !== f)) continue;
        grid.appendChild(slotEl(invKey, s, item, invKey === 'player' && s <= state.hotbarSlots));
        shown++;
    }
    if (f !== 'all' && shown === 0) {
        grid.innerHTML = `<div class="grid-empty">${esc(L('ui_no_matches', 'No items in this category'))}</div>`;
    }
}

document.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip[data-filter]');
    if (!chip) return;
    filters[chip.dataset.inv] = chip.dataset.filter;
    renderGrid(chip.dataset.inv);
});

const OTHER_ICONS = { shop: 'store', stash: 'stash', player: 'player', drop: 'ground' };

function render() {
    if (state.player) {
        $('player-label').textContent = state.player.label || L('ui_satchel', 'Satchel');
        fitTitle($('player-label'), 24, 15);
        setWeight('player', state.player);
        renderGrid('player');
    }
    const other = state.other;
    $('panel-other').classList.toggle('hidden', !other);
    if (other && !isSyntheticGround(other)) setStage('full');
    if (other) {
        $('other-label').textContent = other.label || L('ui_ground', 'Ground');
        fitTitle($('other-label'), 24, 15);
        const subs = {
            stash: L('ui_storage', 'Storage'),
            shop: L('ui_shop_hint', 'Drag to buy · drop here to sell'),
            player: L('ui_searching', 'Searching'),
        };
        $('other-sub').textContent = subs[other.type] || L('ui_drop_here', 'Drop items here');
        const otherIcon = $('other-icon');
        if (otherIcon) otherIcon.className = `ico ico-${OTHER_ICONS[other.type] || 'ground'}`;
        const isShop = other.type === 'shop';
        $('panel-other').classList.toggle('no-weight', isShop);
        if (!isShop) setWeight('other', other);
        renderActions(other);
        renderGrid('other');
    }
}

// header buttons a script registered on this stash
function renderActions(other) {
    const box = $('other-actions');
    const actions = other.type === 'stash' && other.actions ? Object.values(other.actions) : [];
    const key = other.id + '|' + actions.map((a) => a && a.id + ':' + a.label).join('|');
    if (box.dataset.key === key) return; // unchanged: keep the buttons (and their cooldown state)
    box.dataset.key = key;
    box.replaceChildren();
    actions.forEach((a) => {
        if (!a || !a.id || !a.label) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wood-btn';
        btn.textContent = a.label;
        btn.title = a.label;
        btn.addEventListener('click', () => {
            if (btn.disabled) return;
            btn.disabled = true;
            setTimeout(() => { btn.disabled = false; }, 1000);
            post('action', { id: a.id });
        });
        box.append(btn);
    });
}

function setInv(key, data) {
    if (data === false) { state[key] = null; return; }
    if (!data) return; // undefined/null = unchanged
    state[key] = { ...data, map: bySlot(data.items) };
}

/* ------------------------------------------------------------------ item details */
function metaRow(icon, label, value) {
    return `<div><span class="ico ico-${icon}"></span><span class="meta-label">${esc(label)}</span><span class="meta-value">${esc(value)}</span></div>`;
}

function showInfo(item, key, slot) {
    const preview = $('info-img');
    const ribbon = $('info-title');

    $('info').classList.toggle('empty', !item);
    ribbon.classList.toggle('empty', !item);

    if (!item) {
        state.info = null;
        ribbon.textContent = '—';
        preview.removeAttribute('src');
        $('info-desc').textContent = L('ui_inspect', 'Hover over an item to inspect it.');
        $('info-meta').innerHTML = '';
        return;
    }

    state.info = { key, slot, item };
    if (stage === 'satchel') setStage('inspect');

    ribbon.textContent = item.label;
    ribbon.title = item.label;
    fitTitle(ribbon, 15, 11);
    $('info-desc').textContent = item.description || '';

    if (item.image || item.name) preview.src = imgSrc(item);
    else preview.removeAttribute('src');

    const rows = [metaRow('weight', L('ui_weight', 'Weight'), `${kg((item.weight || 0) * (item.amount || 1))} ${L('ui_kg', 'kg')}`)];
    if (item.price !== undefined) rows.push(metaRow('misc', L('ui_price', 'Price'), `$${Number(item.price).toFixed(2)}`));
    if (item.buyPrice !== undefined) rows.push(metaRow('misc', L('ui_sells_for', 'Sells for'), `$${Number(item.buyPrice).toFixed(2)}`));

    const info = item.info || {};
    Object.keys(info).forEach((k) => {
        const v = info[k];
        if (v === null || typeof v === 'object') return;
        const icon = k === 'quality' ? 'quality' : k === 'serie' ? 'serial' : 'info';
        rows.push(metaRow(icon, L(`info_${k}`, k), v));
    });

    $('info-meta').innerHTML = rows.join('');
}

/* ------------------------------------------------------------------ amount stepper */
function currentAmountMax() {
    const info = state.info;
    if (!info || !info.item) return 999;
    return Math.max(1, info.item.amount || 1);
}

function stepAmount(delta) {
    const input = $('amount');
    const current = parseInt(input.value, 10) || 0;
    input.value = Math.max(0, Math.min(currentAmountMax(), current + delta));
}

document.addEventListener('click', (e) => {
    if (e.target.closest('#amount-plus')) { stepAmount(1); return; }
    if (e.target.closest('#amount-minus')) { stepAmount(-1); return; }

    // the centre buttons act on the item currently shown in the card
    const zone = e.target.closest('.drop-zone');
    if (!zone || !state.info) return;
    const { key, slot, item } = state.info;
    if (key !== 'player') return;
    if (zone.dataset.zone === 'use') post('use', { slot });
    if (zone.dataset.zone === 'give') post('give', { slot, amount: requestedAmount(item, false, 'player') });
});

/* ------------------------------------------------------------------ drag */
function invId(key) {
    if (key === 'player') return 'player';
    return state.other ? state.other.id : null;
}

function getItem(key, slot) {
    const inv = state[key];
    return inv ? inv.map[slot] : null;
}

function requestedAmount(item, half, key) {
    const isShop = key === 'other' && state.other && state.other.type === 'shop';
    const v = parseInt($('amount').value, 10);
    if (isShop) return v > 0 ? v : 1;
    if (half) return Math.max(1, Math.floor(item.amount / 2));
    if (!v || v <= 0 || v > item.amount) return item.amount;
    return v;
}

const sameInfo = (a, b) => JSON.stringify(a || {}) === JSON.stringify(b || {});

// prefer a stack the server will actually merge into (same name + same metadata)
function firstFreeSlot(key, item) {
    const inv = state[key];
    if (!inv) return null;
    for (let s = 1; s <= inv.slots; s++) {
        const it = inv.map[s];
        if (it && it.name === item.name && !it.unique && sameInfo(it.info, item.info)) return s;
    }
    for (let s = 1; s <= inv.slots; s++) if (!inv.map[s]) return s;
    return null;
}

function move(fromKey, fromSlot, toKey, toSlot, amount) {
    const from = invId(fromKey), to = invId(toKey);
    if (!from || !to) return;
    post('move', { from, to, fromSlot, toSlot, amount });
}

document.addEventListener('mousedown', (e) => {
    const el = e.target.closest('.slot.filled');
    if (!el || !state.open || el.closest('#hotbar')) return;
    const key = el.dataset.inv, slot = +el.dataset.slot;
    const item = getItem(key, slot);
    if (!item) return;
    if (key === 'player' && stage === 'satchel') setStage('inspect');

    if (e.button === 2) { // right click: context menu
        openMenu(e.clientX, e.clientY, key, slot, item);
        return;
    }
    if (e.button !== 0) return;

    if (e.ctrlKey) { // quick move
        const target = key === 'player' ? 'other' : 'player';
        if (!state[target]) return;
        const to = state[target].type === 'shop' ? 1 : firstFreeSlot(target, item);
        if (to) move(key, slot, target, to, requestedAmount(item, e.shiftKey, key));
        return;
    }

    state.drag = { key, slot, item, amount: requestedAmount(item, e.shiftKey, key), el, startX: e.clientX, startY: e.clientY, active: false };
});

document.addEventListener('mousemove', (e) => {
    const d = state.drag;
    if (!d) return;
    if (!d.active) {
        if (Math.abs(e.clientX - d.startX) + Math.abs(e.clientY - d.startY) < 5) return;
        d.active = true;
        d.el.classList.add('dragging');
        const g = $('ghost');
        g.innerHTML = `<img src="${esc(imgSrc(d.item))}"><div class="qty">${d.amount}</div>`;
        g.classList.remove('hidden');
    }
    // item ditarik keluar dari satchel -> ground muncul
    if (stage === 'inspect' && d.key === 'player' && dragLeftSatchel(e.clientX, e.clientY)) setStage('full');
    const g = $('ghost');
    g.style.left = (e.clientX - 35) + 'px';
    g.style.top = (e.clientY - 35) + 'px';
    document.querySelectorAll('.drag-over').forEach((n) => n.classList.remove('drag-over'));
    const over = document.elementFromPoint(e.clientX, e.clientY);
    const target = over && (over.closest('#app .slot') || over.closest('.drop-zone'));
    if (target) target.classList.add('drag-over');
});

document.addEventListener('mouseup', (e) => {
    const d = state.drag;
    state.drag = null;
    if (!d) return;
    $('ghost').classList.add('hidden');
    d.el.classList.remove('dragging');
    document.querySelectorAll('.drag-over').forEach((n) => n.classList.remove('drag-over'));

    if (!d.active) {
        // a plain click selects the item so the USE / GIVE buttons act on it
        document.querySelectorAll('.slot.selected').forEach((n) => n.classList.remove('selected'));
        d.el.classList.add('selected');
        showInfo(d.item, d.key, d.slot);
        return;
    }

    const over = document.elementFromPoint(e.clientX, e.clientY);
    if (!over) return;

    const zone = over.closest('.drop-zone');
    if (zone) {
        if (d.key !== 'player') return;
        if (zone.dataset.zone === 'use') post('use', { slot: d.slot });
        if (zone.dataset.zone === 'give') post('give', { slot: d.slot, amount: d.amount });
        return;
    }

    const slotEl = over.closest('#app .slot');
    if (!slotEl) return;
    const toKey = slotEl.dataset.inv, toSlot = +slotEl.dataset.slot;
    if (toKey === d.key && toSlot === d.slot) return;
    move(d.key, d.slot, toKey, toSlot, d.amount);
});

document.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('dblclick', (e) => {
    const el = e.target.closest('#grid-player .slot.filled');
    if (el) post('use', { slot: +el.dataset.slot });
});

document.addEventListener('mouseover', (e) => {
    const el = e.target.closest('#app .slot.filled');
    if (el) showInfo(getItem(el.dataset.inv, +el.dataset.slot), el.dataset.inv, +el.dataset.slot);
});

document.addEventListener('click', (e) => {
    if (e.target.closest('[data-action="close"]')) post('close');
});

document.addEventListener('keyup', (e) => {
    if (!state.open) return;
    if (!$('amount-modal').classList.contains('hidden')) {
        if (e.key === 'Escape') closeAmountModal();
        if (e.key === 'Enter') confirmAmountModal();
        return;
    }
    if (!$('ctx').classList.contains('hidden') && e.key === 'Escape') return closeMenu();
    if (document.activeElement === $('amount') && e.key !== 'Escape') return;
    if (e.key === 'Escape' || e.key === 'Tab' || e.key.toLowerCase() === 'i') post('close');
});

/* ------------------------------------------------------------------ right-click menu */
function firstEmptySlot(key) {
    const inv = state[key];
    if (!inv) return null;
    for (let s = 1; s <= inv.slots; s++) if (!inv.map[s]) return s;
    return null;
}

const half = (n) => Math.max(1, Math.floor(n / 2));

// amount picker: n | 'half' | 'all' | 'ask'
function withAmount(item, choice, fn, max) {
    max = max || item.amount || 1;
    if (choice === 'ask') return openAmountModal(item, max, fn);
    const n = choice === 'all' ? max : choice === 'half' ? half(max) : choice;
    fn(Math.min(Math.max(1, n), max));
}

function amountSub(item, fn, opts = {}) {
    const max = opts.max || item.amount || 1;
    const subs = [{ label: L('ui_one', 'One'), run: () => withAmount(item, 1, fn, max) }];
    if (!opts.noHalf && max > 1) subs.push({ label: L('ui_half', 'Half'), run: () => withAmount(item, 'half', fn, max) });
    if (!opts.noAll && max > 1) subs.push({ label: L('ui_all_amount', 'All'), run: () => withAmount(item, 'all', fn, max) });
    subs.push({ label: L('ui_enter_amount', 'Amount…'), run: () => withAmount(item, 'ask', fn, max) });
    return subs;
}

function buildMenu(key, slot, item) {
    const other = state.other;
    const otherKey = key === 'player' ? 'other' : 'player';
    const entries = [];
    const isShop = key === 'other' && other && other.type === 'shop';

    if (isShop) {
        entries.push({ label: L('ui_buy', 'Buy'), sub: amountSub(item, (n) => {
            const to = firstFreeSlot('player', item);
            if (to) move('other', slot, 'player', to, n);
        }, { max: item.amount || 1000, noAll: !item.amount, noHalf: true }) });
        return entries;
    }

    if (key === 'player') {
        if (item.useable || item.type === 'weapon' || item.type === 'weapon_thrown' || item.type === 'equipment') {
            entries.push({ label: L('ui_use', 'Use'), run: () => post('use', { slot }) });
        }
        entries.push({ label: L('ui_give', 'Give'), sub: amountSub(item, (n) => post('give', { slot, amount: n })) });
        entries.push({ label: L('ui_drop', 'Drop'), sub: amountSub(item, (n) => post('drop', { slot, amount: n })) });
    }

    if (other && other.type !== 'shop') {
        const label = key === 'player' ? L('ui_move_to', 'Move to') + ' ' + (other.label || L('ui_ground', 'Ground'))
                                       : L('ui_take', 'Take');
        entries.push({ label, sub: amountSub(item, (n) => {
            const to = firstFreeSlot(otherKey, item);
            if (to) move(key, slot, otherKey, to, n);
        }) });
    } else if (key === 'player' && other && other.type === 'shop') {
        entries.push({ label: L('ui_sell', 'Sell'), sub: amountSub(item, (n) => move('player', slot, 'other', 1, n)) });
    }

    if (!item.unique && item.amount > 1) {
        entries.push({ label: L('ui_split', 'Split'), sub: amountSub(item, (n) => {
            const to = firstEmptySlot(key);
            if (to) move(key, slot, key, to, n);
        }, { noAll: true, max: item.amount - 1 }) });
    }

    if (item.info && item.info.serie) {
        entries.push({ label: L('ui_copy_serial', 'Copy serial'), run: () => copyText(item.info.serie) });
    }
    return entries;
}

function copyText(text) {
    const t = document.createElement('textarea');
    t.value = text;
    document.body.appendChild(t);
    t.select();
    try { document.execCommand('copy'); } catch (err) { /* ignore */ }
    t.remove();
}

function renderMenuList(list, entries) {
    list.innerHTML = '';
    entries.forEach((en) => {
        const li = document.createElement('li');
        li.textContent = en.label;
        if (en.sub) {
            li.classList.add('has-sub');
            const sub = document.createElement('ul');
            sub.className = 'ctx-sub';
            renderMenuList(sub, en.sub);
            li.appendChild(sub);
        } else {
            li.addEventListener('click', (ev) => { ev.stopPropagation(); closeMenu(); en.run(); });
        }
        list.appendChild(li);
    });
}

function openMenu(x, y, key, slot, item) {
    const entries = buildMenu(key, slot, item);
    if (!entries.length) return;
    const menu = $('ctx');
    $('ctx-title').textContent = item.label;
    renderMenuList($('ctx-list'), entries);
    menu.classList.remove('hidden', 'flip');
    const w = menu.offsetWidth, h = menu.offsetHeight;
    const left = Math.min(x, window.innerWidth - w - 8);
    menu.style.left = left + 'px';
    menu.style.top = Math.min(y, window.innerHeight - h - 8) + 'px';
    // open submenus to the left when there is no room on the right
    if (left + w * 2 > window.innerWidth) menu.classList.add('flip');
}

function closeMenu() { $('ctx').classList.add('hidden'); }

document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('#ctx')) closeMenu();
}, true);

/* ------------------------------------------------------------------ amount modal */
let amountCb = null, amountMax = 1;
function openAmountModal(item, max, cb) {
    amountCb = cb; amountMax = max;
    $('amount-modal-title').textContent = item.label;
    $('amount-modal-max').textContent = L('ui_max', 'Max') + ': ' + max;
    const input = $('amount-modal-input');
    input.max = max; input.value = 1;
    $('amount-modal').classList.remove('hidden');
    setTimeout(() => { input.focus(); }, 0);
}
function closeAmountModal() { $('amount-modal').classList.add('hidden'); amountCb = null; }
function confirmAmountModal() {
    const n = parseInt($('amount-modal-input').value, 10);
    const cb = amountCb;
    closeAmountModal();
    if (cb && n > 0) cb(Math.min(n, amountMax));
}
document.addEventListener('click', (e) => {
    if (e.target.closest('[data-modal="confirm"]')) confirmAmountModal();
    if (e.target.closest('[data-modal="cancel"]')) closeAmountModal();
});

/* ------------------------------------------------------------------ hotbar */
let hotbarTimer = null;
function showHotbar(items) {
    const bar = $('hotbar');
    bar.innerHTML = '';
    const map = bySlot(items);
    for (let s = 1; s <= state.hotbarSlots; s++) bar.appendChild(slotEl('hotbar', s, map[s], true));
    bar.classList.remove('hidden');
    clearTimeout(hotbarTimer);
    hotbarTimer = setTimeout(() => bar.classList.add('hidden'), 3000);
}

/* ------------------------------------------------------------------ messages */
window.addEventListener('message', ({ data: msg }) => {
    const d = msg.data || {};
    switch (msg.action) {
        case 'open':
            state.open = true;
            state.imagePath = d.imagePath || state.imagePath;
            state.hotbarSlots = d.hotbarSlots || 5;
            state.other = null;
            state.info = null;
            $('other-actions').dataset.key = '';
            $('other-actions').replaceChildren();
            if (d.labels) labels = d.labels;
            categoryLabels = d.categoryLabels || {};
            filters.other = 'all';
            applyLabels();
            showInfo(null);
            setInv('player', d.player);
            setInv('other', d.other);
            $('amount').value = 0;
            $('hotbar').classList.add('hidden');
            setStage('satchel', true);
            $('app').classList.remove('hidden');
            render();
            break;
        case 'refresh':
            setInv('player', d.player);
            setInv('other', d.other);
            render();
            break;
        case 'close':
            closeMenu();
            closeAmountModal();
            state.open = false;
            state.drag = null;
            state.info = null;
            $('ghost').classList.add('hidden');
            $('app').classList.add('hidden');
            break;
        case 'hotbar':
            state.imagePath = d.imagePath || state.imagePath;
            showHotbar(d.items);
            break;
    }
});
