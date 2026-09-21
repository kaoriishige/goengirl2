/**
 * ご縁ガール 紹介先専用ページ スクリプト (spot/spot.js)
 */

let currentToken = '';
let currentSpotData = null;
let uploadedAssets = [];

document.addEventListener('DOMContentLoaded', async () => {
  const urlParams = new URLSearchParams(window.location.search);
  currentToken = urlParams.get('token') || '';

  if (!currentToken) {
    showError('URLが無効です', '確認用URLのトークンパラメータが指定されていません。');
    return;
  }

  await verifyToken();
  setupDropzone();
});

function showError(title, message) {
  document.getElementById('loading-view').style.display = 'none';
  document.getElementById('main-view').style.display = 'none';
  document.getElementById('error-view').style.display = 'block';
  document.getElementById('error-title').textContent = title;
  document.getElementById('error-message').textContent = message;
}

async function verifyToken() {
  const res = await window.goenApi.verifySpotPortal(currentToken);
  if (!res.ok) {
    showError('アクセスできません', res.error || 'この確認URLは無効か、有効期限が切れています。');
    return;
  }

  currentSpotData = res.data;
  renderSpotView(res.data);
}

function renderSpotView(data) {
  const spot = data.spot;
  document.getElementById('loading-view').style.display = 'none';
  document.getElementById('error-view').style.display = 'none';
  document.getElementById('main-view').style.display = 'block';

  document.getElementById('spot-name-header').textContent = `${spot.name} 様`;
  document.getElementById('recommender-name').textContent = data.recommender_name || '近隣の提携パートナー様';
  document.getElementById('spot-experience-text').textContent = spot.experience || '地域の魅力・体験のご紹介';

  if (data.operator_info) {
    const info = data.operator_info;
    document.getElementById('operator-info-text').innerHTML = `
      <strong>${info.org_name || 'ご縁ガール運営事務局'}</strong><br>
      担当: ${info.contact_person || '運営担当'}<br>
      TEL: ${info.phone || '0287-00-0000'} / Email: ${info.email || 'info@goengirl.com'}
    `;
    document.getElementById('footer-operator-text').textContent = `${info.org_name} (TEL: ${info.phone})`;
  }
}

function handlePermTypeChange(type) {
  const cardCommon = document.getElementById('card-perm-common');
  const cardIndiv = document.getElementById('card-perm-individual');
  if (type === 'COMMON') {
    cardCommon.classList.add('selected');
    cardIndiv.classList.remove('selected');
  } else {
    cardCommon.classList.remove('selected');
    cardIndiv.classList.add('selected');
  }
}

function setupDropzone() {
  const dropzone = document.getElementById('dropzone');
  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    dropzone.addEventListener(eventName, preventDefaults, false);
  });
  function preventDefaults(e) {
    e.preventDefault();
    e.stopPropagation();
  }

  dropzone.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    const files = dt.files;
    handleFileSelect(files);
  });
}

async function handleFileSelect(files) {
  if (!files || files.length === 0) return;

  for (const file of Array.from(files)) {
    await uploadSingleFile(file);
  }
}

async function uploadSingleFile(file) {
  const listContainer = document.getElementById('uploaded-files-list');
  const itemEl = document.createElement('div');
  itemEl.style.cssText = 'background: #fafbfc; border: 1px solid var(--border); border-radius: 6px; padding: 10px 14px; font-size: 13px; display: flex; justify-content: space-between; align-items: center;';
  itemEl.innerHTML = `
    <span>📄 ${file.name} (${(file.size / 1024 / 1024).toFixed(2)}MB)</span>
    <span style="color: var(--primary); font-weight: 700;">アップロード中...</span>
  `;
  listContainer.appendChild(itemEl);

  try {
    const res = await fetch(`http://localhost:8090/api/spot-portal/upload-asset?token=${encodeURIComponent(currentToken)}`, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'X-Filename': encodeURIComponent(file.name)
      },
      body: file
    });

    const json = await res.json().catch(() => ({}));
    if (res.ok && json.success) {
      uploadedAssets.push(json.asset_id);
      itemEl.innerHTML = `
        <span>✔ <strong>${file.name}</strong></span>
        <span style="color: var(--success); font-weight: 700;">アップロード完了 (検査中)</span>
      `;
    } else {
      itemEl.innerHTML = `
        <span style="color: var(--danger);">✕ ${file.name}</span>
        <span style="color: var(--danger); font-size: 11px;">${json.error || '検査エラー'}</span>
      `;
    }
  } catch (err) {
    itemEl.innerHTML = `
      <span style="color: var(--danger);">✕ ${file.name}</span>
      <span style="color: var(--danger); font-size: 11px;">通信エラー</span>
    `;
  }
}

async function submitConsent(action) {
  const granterName = document.getElementById('granter-name').value.trim();
  const granterRole = document.getElementById('granter-role').value.trim();
  const notes = document.getElementById('notes').value.trim();
  const partnershipIntent = document.getElementById('partnership-intent').value;

  const permTypeRadio = document.querySelector('input[name="permission_type"]:checked');
  const permissionType = permTypeRadio ? permTypeRadio.value : 'COMMON';

  if (action === 'CONSENT') {
    if (!granterName || !granterRole) {
      alert('ご回答者様のお名前と役職を入力してください。');
      return;
    }
  } else if (action === 'DECLINE') {
    if (!confirm('本当に今回の紹介企画を辞退されますか？')) {
      return;
    }
  }

  const payload = {
    token: currentToken,
    action,
    permission_type: permissionType,
    granter_name: granterName,
    granter_role: granterRole,
    notes,
    partnership_intent: partnershipIntent,
    allowed_sns: ['instagram', 'tiktok', 'youtube']
  };

  const res = await window.goenApi.submitSpotConsent(payload);
  if (res.ok) {
    alert(action === 'CONSENT' ? 'ご承諾を安全に受け付けました。誠にありがとうございます！' : '辞退のご連絡を受け付けました。ご協力ありがとうございました。');
    window.location.reload();
  } else {
    alert('エラー: ' + (res.error || '送信に失敗しました'));
  }
}
