import { siteUrl } from '../site-url.js';

export function formatSignedPctVi(value, { signed = true } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) return `${String(value)}%`;
  const text = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(Math.abs(n));
  return `${signed && n > 0 ? '+' : n < 0 ? '-' : ''}${text}%`;
}

export function createBreakthroughModal(shared) {
  const { showModal, closeModal } = shared;
  function openBreakthroughModal(viewProvider, onAttempt) {
    let selection = { pillIds: [], burnMode: 'none', desiredQuality: 'any' };
    let pending = false;
    let renderSeq = 0;
    const render = async (focusSelector) => {
      const seq = ++renderSeq;
      const view = (await viewProvider(selection)) || {};
      if (seq !== renderSeq) return;
      const body = document.createElement('section');
      body.className = 'bt-modal';
      const banner = document.createElement('div');
      banner.className = 'bt-storm-banner';
      banner.setAttribute('aria-hidden', 'true');
      const bannerFallback = () => {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 720 112');
        svg.setAttribute('preserveAspectRatio', 'none');
        const wave = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        wave.setAttribute('d', 'M0 74 Q90 12 190 57T390 42T560 61T720 22V112H0Z');
        wave.setAttribute('fill', 'currentColor');
        wave.setAttribute('opacity', '.24');
        const seal = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        seal.setAttribute('d', 'M410 0 390 42 423 35 399 73 455 31 427 37 448 0Z');
        seal.setAttribute('fill', 'var(--seal)');
        seal.setAttribute('opacity', '.72');
        svg.append(wave, seal);
        banner.replaceChildren(svg);
      };
      const bannerImg = document.createElement('img');
      bannerImg.alt = '';
      bannerImg.decoding = 'async';
      bannerImg.src = siteUrl('assets/scenes/breakthrough/tribulation-banner.webp');
      bannerImg.addEventListener('error', bannerFallback, { once: true });
      banner.append(bannerImg);
      body.append(banner);
      if (!view.ready) {
        const empty = document.createElement('p'); empty.className = 'bt-empty'; empty.textContent = view.statusVi || 'Chưa thể xung kích lúc này.'; body.append(empty);
      } else {
        const heading = document.createElement('header'); heading.className = 'bt-heading';
        const title = document.createElement('h2'); title.textContent = `Xung kích ${view.nextNameVi || ''}`; heading.append(title);
        const status = document.createElement('p');
        status.className = 'bt-status';
        const prepText = view.prepDays ? ` · chuẩn bị ${view.prepDays} ngày` : '';
        status.textContent = `${view.statusVi || 'Viên mãn, tu vi đã đầy'}${prepText}`;
        heading.append(status);
        const place = document.createElement('p'); place.className = 'bt-place';
        const s1 = document.createElement('span'); s1.textContent = view.locationLabel || '';
        const s2 = document.createElement('span'); s2.textContent = view.qiDensityVi || '';
        const s3 = document.createElement('span'); s3.textContent = view.auraVi || '';
        place.append(s1, ' · linh khí ', s2, ' · ', s3); heading.append(place); body.append(heading);
        const ledger = document.createElement('section'); ledger.className = 'bt-ledger'; ledger.setAttribute('aria-label', 'Phân tích tỉ lệ');
        for (const row of view.rows || []) {
          const line = document.createElement('div');
          line.className = `bt-ledger-row${row.tone === 'bad' ? ' is-bad' : row.tone === 'good' ? ' is-good' : ''}`;
          const label = document.createElement('span');
          label.textContent = row.label || row.labelVi || '';
          if (row.note) label.title = row.note;
          const dots = document.createElement('i');
          dots.setAttribute('aria-hidden', 'true');
          const pct = document.createElement('strong');
          pct.textContent = formatSignedPctVi(row.valuePct ?? row.value ?? row.pct, { signed: row.key !== 'base' });
          line.append(label, dots, pct);
          ledger.append(line);
        }
        const total = document.createElement('div'); total.className = 'bt-total';
        const lbl = document.createElement('strong'); lbl.textContent = 'Tỉ lệ thành công';
        const val = document.createElement('b'); val.textContent = `${view.chancePct ?? 0}%`;
        total.append(lbl, val); ledger.append(total);
        if (view.clampNoteVi) { const note = document.createElement('p'); note.className = 'bt-note'; note.textContent = view.clampNoteVi; ledger.append(note); } body.append(ledger);
        const field = (legendText) => { const fs = document.createElement('fieldset'); fs.className = 'bt-fieldset'; const legend = document.createElement('legend'); legend.textContent = legendText; fs.append(legend); return fs; };
        const pills = field('Đan phụ trợ (tối đa 2 loại, mỗi loại 1 viên)');
        const selectedIds = (view.selectedPillIds || selection.pillIds).map(Number);
        for (const pill of view.pills || []) {
          const pid = Number(pill.id ?? pill.itemId);
          const isChecked = selectedIds.includes(pid);
          const isDisabled = Boolean(pill.disabled || pill.weak) || (!isChecked && selectedIds.length >= 2);
          const label = document.createElement('label');
          label.className = `bt-pill${isDisabled && !isChecked ? ' is-dim' : ''}`;
          const input = document.createElement('input');
          input.type = 'checkbox';
          input.value = String(pid);
          input.checked = isChecked;
          input.disabled = isDisabled;
          input.setAttribute('aria-label', `${pill.nameVi || pill.name || ''} ×${pill.qty || 0}`);
          const art = document.createElement('span');
          art.className = 'bt-pill-art';
          const img = document.createElement('img');
          img.alt = '';
          img.src = siteUrl(`assets/icons/items/${encodeURIComponent(pill.code || pill.icon || pid)}.webp`);
          img.addEventListener('error', () => { img.remove(); art.textContent = (pill.nameVi || pill.name || '?').slice(0, 1); });
          art.append(img);
          const copy = document.createElement('span');
          copy.className = 'bt-pill-copy';
          const name = document.createElement('strong');
          name.textContent = `${pill.nameVi || pill.name || ''} ×${pill.qty || 0}`;
          const effect = document.createElement('small');
          effect.textContent = pill.disabled && pill.reasonVi
            ? pill.reasonVi
            : [pill.effectsVi || pill.effectVi || pill.effect || '', pill.wasteNoteVi ? `(${pill.wasteNoteVi})` : ''].filter(Boolean).join(' · ');
          copy.append(name, effect);
          label.append(input, art, copy);
          input.addEventListener('change', () => {
            const ids = [...body.querySelectorAll('.bt-pill input:checked')].map((x) => Number(x.value)).filter(Number.isFinite);
            if (ids.length > 2) ids.splice(2);
            selection = { ...selection, pillIds: ids };
            render('.bt-pill input:checked');
          });
          pills.append(label);
        }
        if (!(view.pills || []).length) { const emptyPill = document.createElement('p'); emptyPill.className = 'bt-note'; emptyPill.textContent = 'Không có đan phụ trợ phù hợp trong hành trang thành này.'; pills.append(emptyPill); }
        body.append(pills);
        const burn = field('Thiêu đốt thọ nguyên (mất vĩnh viễn)');
        for (const option of view.burnOptions || []) {
          const optKey = option.key ?? option.id ?? option.value;
          const label = document.createElement('label');
          label.className = `bt-choice${option.disabled ? ' is-dim' : ''}`;
          const input = document.createElement('input');
          input.type = 'radio';
          input.name = 'bt-burn-mode';
          input.value = optKey;
          input.checked = optKey === (view.burnMode ?? selection.burnMode);
          input.disabled = Boolean(option.disabled);
          const text = document.createElement('span');
          text.textContent = option.labelVi || option.label || (optKey === 'none' ? 'Không' : `${option.costYears ?? 0} năm · +${option.bonusPct ?? 0}%`);
          if (option.disabled && option.reasonVi) text.title = option.reasonVi;
          input.addEventListener('change', () => { selection = { ...selection, burnMode: optKey }; render('.bt-choice input:checked'); });
          label.append(input, text);
          burn.append(label);
        }
        body.append(burn);
        const quality = field('Cầu phẩm');
        const select = document.createElement('select');
        select.setAttribute('aria-label', 'Cầu phẩm');
        for (const option of view.desiredQualityOptions || [{ key: 'any', labelVi: 'Không giới hạn' }, { key: 'pham', labelVi: 'Phàm Phẩm' }, { key: 'dia', labelVi: 'Địa Phẩm' }, { key: 'thien', labelVi: 'Thiên Đạo Phẩm' }]) {
          const opt = document.createElement('option');
          opt.value = option.key ?? option.id ?? option.value;
          opt.textContent = option.labelVi || option.label;
          select.append(opt);
        }
        select.value = view.desiredQuality ?? selection.desiredQuality;
        select.addEventListener('change', () => { selection = { ...selection, desiredQuality: select.value }; render('select'); });
        quality.append(select);
        const projected = document.createElement('p'); projected.className = 'bt-projected'; projected.textContent = `Phẩm chất dự kiến: ${view.projectedQuality || '—'}`; quality.append(projected);
        if (view.desiredWarningVi) { const warning = document.createElement('p'); warning.className = 'bt-warning'; warning.setAttribute('role', 'alert'); warning.textContent = view.desiredWarningVi; quality.append(warning); }
        body.append(quality);
      }
      const footer = document.createElement('footer'); footer.className = 'bt-footer'; const primary = document.createElement('button'); primary.type = 'button'; primary.className = 'btn btn-seal'; primary.textContent = `Xung kích (${view.chancePct ?? 0}%)`; primary.disabled = !view.ready || pending; primary.addEventListener('click', async () => { if (pending || !view.ready) return; pending = true; primary.disabled = true; try { const result = await onAttempt(selection); if (result?.keepOpen) { pending = false; render(); } else closeModal(); } catch (error) { pending = false; const message = document.createElement('p'); message.className = 'bt-warning'; message.setAttribute('role', 'alert'); message.textContent = error?.message || 'Xung kích chưa hoàn tất.'; body.append(message); primary.disabled = false; } }); const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'btn btn-ghost'; cancel.textContent = 'Thôi'; cancel.addEventListener('click', closeModal); footer.append(primary, cancel); body.append(footer);
      showModal(`Xung kích ${view.nextNameVi || ''}`, view.statusVi || '', [body]); if (focusSelector) body.querySelector(focusSelector)?.focus();
    }; render();
  }
  return { openBreakthroughModal };
}
