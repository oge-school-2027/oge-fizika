// Ссылка на твою базу данных Firebase (Сингапур):
const FIREBASE_DB_URL = 'https://oge-trener-2027-default-rtdb.asia-southeast1.firebasedatabase.app';

firebase.initializeApp({ databaseURL: FIREBASE_DB_URL });
const db = firebase.database();

const BARTER_DEPOSIT = 15;
const BANNED_WORDS = ['оскорб', 'травл', 'удар', 'драк', 'взорв', 'сигарет', 'вейп', 'руб', '₽', 'деньг', 'сбп', 'карт'];
const RANDOM_NICKS = ['Тень_Этажа', 'Фантом_Системы', 'Агент_Хаоса', 'Призрак_Школы', 'Ниндзя_Ночи', 'Сталкер_Зоны', 'Мистер_Икс', 'Невидимка'];

let currentTab = 'all';
let allPostsCache = [];
let activeChatPostId = null;
let activeProofPostId = null;
let tapTimes = [];

function getDeviceFingerprint() {
    const raw = [
        navigator.userAgent,
        screen.width + 'x' + screen.height,
        Intl.DateTimeFormat().resolvedOptions().timeZone,
        navigator.hardwareConcurrency || 0
    ].join('|');
    let hash = 0;
    for (let i = 0; i < raw.length; i++) {
        hash = ((hash << 5) - hash) + raw.charCodeAt(i);
        hash |= 0;
    }
    return 'dev_' + Math.abs(hash);
}

function getRank(karma) {
    if (karma >= 150) return 'Босс теней';
    if (karma >= 80) return 'Авторитет';
    if (karma >= 30) return 'Решала';
    return 'Новичок';
}

function genRandomNick() {
    const base = RANDOM_NICKS[Math.floor(Math.random() * RANDOM_NICKS.length)];
    const num = Math.floor(10 + Math.random() * 89);
    document.getElementById('reg-name').value = `${base}_${num}`;
}

function togglePanic() {
    const cam = document.getElementById('camouflage');
    const app = document.getElementById('app');
    const isCam = cam.style.display === 'block';
    cam.style.display = isCam ? 'none' : 'block';
    app.style.display = isCam ? 'block' : 'none';
}

document.addEventListener('click', (e) => {
    if (['INPUT', 'TEXTAREA', 'BUTTON', 'SELECT', 'A'].includes(e.target.tagName)) return;
    const now = Date.now();
    tapTimes = tapTimes.filter(t => now - t < 600);
    tapTimes.push(now);
    if (tapTimes.length >= 3) {
        tapTimes = [];
        togglePanic();
    }
});

function escapeHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function safeKey(str) {
    return String(str).replace(/[.#$\[\]\/]/g, '_');
}

function getUser() {
    return JSON.parse(localStorage.getItem('school_hub_user_v4'));
}

function saveUser(user) {
    localStorage.setItem('school_hub_user_v4', JSON.stringify(user));
    updateProfileUI();
}

async function syncUserFromDB() {
    const user = getUser();
    if (!user) return;
    const snap = await db.ref('users/' + safeKey(user.username)).once('value');
    const remote = snap.val();
    if (remote) {
        if (remote.banned) {
            localStorage.removeItem('school_hub_user_v4');
            alert('Твой аккаунт заблокирован администратором.');
            location.reload();
            return;
        }
        user.coins = remote.coins ?? user.coins;
        user.karma = remote.karma ?? user.karma;
        user.completed = remote.completed ?? 0;
        user.nickStyle = remote.nickStyle ?? '';
        user.customTitle = remote.customTitle ?? '';
        user.hideGrade = remote.hideGrade ?? false;
        user.verified = remote.verified ?? false;
        user.isScammer = remote.isScammer ?? false;
        user.friendInvite = remote.friendInvite ?? '';
        saveUser(user);
    }
}

function updateProfileUI() {
    const user = getUser();
    if (!user) return;
    const nameEl = document.getElementById('user-name');
    const gradeStr = (user.grade && !user.hideGrade) ? ` (${user.grade})` : '';
    nameEl.innerText = `${user.username}${gradeStr}`;
    nameEl.className = user.nickStyle || '';

    const titleEl = document.getElementById('user-custom-title');
    if (user.customTitle) {
        titleEl.style.display = 'block';
        titleEl.innerText = `⚡ ${user.customTitle}`;
    } else {
        titleEl.style.display = 'none';
    }

    document.getElementById('user-verified').style.display = user.verified ? 'inline' : 'none';
    document.getElementById('user-scammer').style.display = user.isScammer ? 'inline' : 'none';
    document.getElementById('user-rank').innerText = getRank(user.karma);
    document.getElementById('user-coins').innerText = user.coins;
    document.getElementById('user-karma').innerText = user.karma;

    if (user.friendInvite) {
        document.getElementById('invite-hint').innerText = user.friendInvite;
    } else {
        const left = Math.max(0, 2 - (user.completed || 0));
        document.getElementById('invite-hint').innerText = `🔒 Ещё ${left} дела`;
    }

    if (user.isAdmin) {
        document.getElementById('admin-panel-btn').style.display = 'inline-block';
    }
}

function copyInvite() {
    const user = getUser();
    if (!user) return;
    if (!user.friendInvite) {
        return alert('Выполни 2 задания, чтобы получить инвайт для друга!');
    }
    navigator.clipboard.writeText(user.friendInvite);
    alert(`Инвайт ${user.friendInvite} скопирован!`);
}
async function register() {
    const code = document.getElementById('inv-code').value.trim().toUpperCase();
    const username = document.getElementById('reg-name').value.trim();
    const grade = document.getElementById('reg-grade').value.trim();
    const btn = document.getElementById('reg-btn');

    if (!code || !username) {
        return alert('Введи инвайт-код и придумай позывной!');
    }

    btn.disabled = true;
    btn.innerText = 'Проверка...';

    const isAdmin = (code === 'BOSS-ADMIN');
    const fp = getDeviceFingerprint();

    if (!isAdmin) {
        const devSnap = await db.ref('devices/' + fp).once('value');
        if (devSnap.exists()) {
            btn.disabled = false;
            btn.innerText = 'Войти в систему';
            return alert('Античит: с этого устройства аккаунт уже создан!');
        }

        const invSnap = await db.ref('invites/' + code).once('value');
        if (invSnap.val() !== true) {
            btn.disabled = false;
            btn.innerText = 'Войти в систему';
            return alert('Неверный или использованный инвайт-код!');
        }
    }

    const userKey = safeKey(username);
    const userSnap = await db.ref('users/' + userKey).once('value');
    if (userSnap.exists()) {
        btn.disabled = false;
        btn.innerText = 'Войти в систему';
        return alert('Позывной занят! Нажми 🎲.');
    }

    if (!isAdmin) {
        await db.ref('invites/' + code).set(false);
        await db.ref('devices/' + fp).set(userKey);
    }

    const user = {
        username,
        grade,
        karma: 10,
        coins: isAdmin ? 1000 : 25,
        completed: 0,
        nickStyle: isAdmin ? 'neon-nick' : '',
        customTitle: isAdmin ? 'Создатель системы' : '',
        hideGrade: false,
        verified: isAdmin,
        isScammer: false,
        banned: false,
        friendInvite: '',
        isAdmin
    };

    await db.ref('users/' + userKey).set(user);
    saveUser(user);
    location.reload();
}

function toggleForm() {
    const f = document.getElementById('create-form');
    const fab = document.getElementById('fab-btn');
    const isOpen = f.style.display === 'block';
    f.style.display = isOpen ? 'none' : 'block';
    fab.innerText = isOpen ? '+' : '✕';
}

function toggleCreateFields() {
    const type = document.getElementById('p-type').value;
    document.getElementById('standard-fields').style.display = type === 'poll' ? 'none' : 'block';
    document.getElementById('poll-fields').style.display = type === 'poll' ? 'block' : 'none';
}

function toggleRewardInput() {
    const rType = document.getElementById('p-reward-type').value;
    document.getElementById('p-reward-hc').style.display = rType === 'hc' ? 'block' : 'none';
    document.getElementById('p-reward-barter').style.display = rType === 'barter' ? 'block' : 'none';
}

async function createPost() {
    const user = getUser();
    const lastPostTime = Number(localStorage.getItem('last_post_ts') || 0);
    if (!user.isAdmin && Date.now() - lastPostTime < 120000) {
        const waitSec = Math.ceil((120000 - (Date.now() - lastPostTime)) / 1000);
        return alert(`Подожди ещё ${waitSec} сек. перед новой публикацией.`);
    }

    const type = document.getElementById('p-type').value;

    if (type === 'poll') {
        const question = document.getElementById('poll-question').value.trim();
        const opt1 = document.getElementById('poll-opt1').value.trim();
        const opt2 = document.getElementById('poll-opt2').value.trim();
        const opt3 = document.getElementById('poll-opt3').value.trim();
        if (!question || !opt1 || !opt2) return alert('Заполни вопрос и минимум два варианта!');
        if (BANNED_WORDS.some(w => (question + opt1 + opt2 + opt3).toLowerCase().includes(w))) {
            return alert('Стоп-слово!');
        }

        const newRef = db.ref('posts').push();
        await newRef.set({
            id: newRef.key,
            post_type: 'poll',
            title: question,
            opt1, opt2, opt3,
            votes1: 0, votes2: 0, votes3: 0,
            voters: {},
            author_name: user.username,
            reports: {},
            created_at: Date.now(),
            expires_at: Date.now() + 86400000
        });

        localStorage.setItem('last_post_ts', Date.now());
        document.getElementById('poll-question').value = '';
        document.getElementById('poll-opt1').value = '';
        document.getElementById('poll-opt2').value = '';
        document.getElementById('poll-opt3').value = '';
        toggleForm();
        return;
    }

    const title = document.getElementById('p-title').value.trim();
    const description = document.getElementById('p-desc').value.trim();
    const rType = document.getElementById('p-reward-type').value;
    const ttlVal = Math.max(1, Number(document.getElementById('p-ttl-val').value) || 1);
    const ttlUnit = Number(document.getElementById('p-ttl-unit').value);
    const ttlMins = ttlVal * ttlUnit;

    if (!title || !description) return alert('Заполни суть и подробности!');

    let rewardText = '';
    let escrowHc = 0;
    let isBarter = false;

    if (rType === 'hc') {
        escrowHc = Math.floor(Number(document.getElementById('p-reward-hc').value));
        if (!escrowHc || escrowHc < 5) return alert('Минимальная оплата — 5 HC!');
        if (user.coins < escrowHc) return alert('Не хватает HC на балансе!');
        rewardText = `${escrowHc} HC`;
    } else {
        isBarter = true;
        if (user.coins < BARTER_DEPOSIT) {
            return alert(`Для бартера нужен залог ${BARTER_DEPOSIT} HC (вернётся после подтверждения)!`);
        }
        escrowHc = BARTER_DEPOSIT;
        const item = document.getElementById('p-reward-barter').value.trim() || 'Ништяки';
        rewardText = `${item} (залог ${BARTER_DEPOSIT} HC)`;
    }

    const fullText = (title + ' ' + description + ' ' + rewardText).toLowerCase();
    if (BANNED_WORDS.some(w => fullText.includes(w))) {
        return alert('Стоп-слово! Без реальных денег и запрещённых тем.');
    }

    user.coins -= escrowHc;
    saveUser(user);
    await db.ref('users/' + safeKey(user.username) + '/coins').set(user.coins);

    const newRef = db.ref('posts').push();
    await newRef.set({
        id: newRef.key,
        post_type: type,
        category: document.getElementById('p-cat').value,
        title,
        description,
        reward: rewardText,
        escrow_hc: escrowHc,
        is_barter: isBarter,
        author_name: user.username,
        author_grade: user.hideGrade ? '' : (user.grade || ''),
        author_verified: user.verified || false,
        author_scammer: user.isScammer || false,
        status: 'open',
        taken_by: '',
        proof_url: '',
        proof_note: '',
        is_pinned: false,
        reports: {},
        created_at: Date.now(),
        expires_at: Date.now() + ttlMins * 60000
    });

    localStorage.setItem('last_post_ts', Date.now());
    document.getElementById('p-title').value = '';
    document.getElementById('p-desc').value = '';
    toggleForm();
}
function switchTab(tab, el) {
    currentTab = tab;
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    el.classList.add('active');

    ['feed', 'vibe-feed', 'leaderboard', 'shop-view'].forEach(id => {
        document.getElementById(id).style.display = 'none';
    });

    if (tab === 'top') {
        document.getElementById('leaderboard').style.display = 'flex';
        loadLeaderboard();
    } else if (tab === 'shop') {
        document.getElementById('shop-view').style.display = 'flex';
        renderShop();
    } else if (tab === 'vibe') {
        document.getElementById('vibe-feed').style.display = 'flex';
        renderPosts();
    } else {
        document.getElementById('feed').style.display = 'flex';
        renderPosts();
    }
}

function startRealtimeFeed() {
    db.ref('posts').on('value', (snap) => {
        const val = snap.val() || {};
        const now = Date.now();
        allPostsCache = Object.values(val)
            .filter(p => {
                const repCount = p.reports ? Object.keys(p.reports).length : 0;
                if (repCount >= 3 && p.status !== 'disputed') return false;
                if (p.expires_at && p.expires_at < now && p.status === 'open') return false;
                return true;
            })
            .sort((a, b) => {
                if (a.status === 'disputed' && b.status !== 'disputed') return -1;
                if (a.is_pinned !== b.is_pinned) return b.is_pinned ? 1 : -1;
                return (b.created_at || 0) - (a.created_at || 0);
            });
        renderPosts();
    });
}

function formatRemaining(expiresAt) {
    if (!expiresAt) return '';
    const diffMins = Math.max(1, Math.round((expiresAt - Date.now()) / 60000));
    if (diffMins < 60) return `⏳ ${diffMins} мин`;
    if (diffMins < 1440) return `⏳ ${Math.round(diffMins / 60)} ч`;
    return `⏳ ${Math.round(diffMins / 1440)} дн`;
}

function renderPosts() {
    const user = getUser();
    if (!user) return;

    if (currentTab === 'vibe') {
        const vibeEl = document.getElementById('vibe-feed');
        const polls = allPostsCache.filter(p => p.post_type === 'poll');
        if (!polls.length) {
            vibeEl.innerHTML = '<p style="text-align:center; color:#8395a7; margin-top:20px;">Пока тихо — закинь первый опрос через «+»!</p>';
            return;
        }
        vibeEl.innerHTML = polls.map(p => {
            const voters = p.voters || {};
            const myVote = voters[safeKey(user.username)];
            const v1 = p.votes1 || 0, v2 = p.votes2 || 0, v3 = p.votes3 || 0;
            const total = v1 + v2 + v3;
            const pct = (v) => total ? Math.round((v / total) * 100) + '%' : '';

            return `
                <div class="card poll">
                    <div class="card-top">
                        <span class="badge poll">📡 Инсайд / Опрос</span>
                        <div>
                            <button class="report-btn" onclick="reportPost('${p.id}')" title="Жалоба">🚩</button>
                            ${(user.isAdmin || p.author_name === user.username) ? `<button class="report-btn" onclick="deletePost('${p.id}')">🗑️</button>` : ''}
                        </div>
                    </div>
                    <h3>${escapeHtml(p.title)}</h3>
                    <button class="poll-opt ${myVote === 1 ? 'voted' : ''}" onclick="votePoll('${p.id}', 1)">
                        <span>${escapeHtml(p.opt1)}</span><b>${myVote ? pct(v1) : ''}</b>
                    </button>
                    <button class="poll-opt ${myVote === 2 ? 'voted' : ''}" onclick="votePoll('${p.id}', 2)">
                        <span>${escapeHtml(p.opt2)}</span><b>${myVote ? pct(v2) : ''}</b>
                    </button>
                    ${p.opt3 ? `<button class="poll-opt ${myVote === 3 ? 'voted' : ''}" onclick="votePoll('${p.id}', 3)">
                        <span>${escapeHtml(p.opt3)}</span><b>${myVote ? pct(v3) : ''}</b>
                    </button>` : ''}
                    <div style="font-size:11px; color:#8395a7;">Голосов: ${total} • Автор: ${escapeHtml(p.author_name)}</div>
                </div>
            `;
        }).join('');
        return;
    }

    const feed = document.getElementById('feed');
    let list = allPostsCache.filter(p => p.post_type !== 'poll');
    if (currentTab !== 'all') {
        list = list.filter(p => p.post_type === currentTab);
    }

    if (!list.length) {
        feed.innerHTML = '<p style="text-align:center; color:#8395a7; margin-top:20px;">Пока пусто — жми «+» и создай первое задание!</p>';
        return;
    }

    feed.innerHTML = list.map(p => {
        const isAuthor = p.author_name === user.username;
        const isTaker = p.taken_by === user.username;
        const isDisputed = p.status === 'disputed';
        const isReview = p.status === 'review';

        let proofHtml = '';
        if (p.proof_url && (isAuthor || isTaker || user.isAdmin || p.status === 'done')) {
            proofHtml = `
                <div class="proof-box">
                    <b>📹 Видео-отчёт от ${escapeHtml(p.taken_by)}:</b><br>
                    <a href="${escapeHtml(p.proof_url)}" target="_blank">${escapeHtml(p.proof_url)}</a>
                    ${p.proof_note ? `<div style="margin-top:4px; color:#c8d6e5;">«${escapeHtml(p.proof_note)}»</div>` : ''}
                </div>
            `;
        }

        let actionBtns = '';
        if (p.status === 'open') {
            if (!isAuthor) {
                actionBtns += `<button class="btn" onclick="takePost('${p.id}')">Взять задание</button>`;
            }
        } else if (p.status === 'taken') {
            if (isAuthor || isTaker || user.isAdmin) {
                actionBtns += `<button class="btn" onclick="openChat('${p.id}', '${escapeHtml(p.title)}')">💬 Чат</button>`;
            }
            if (isTaker) {
                actionBtns += `<button class="btn green" onclick="openProofModal('${p.id}')">📹 Сдать отчёт</button>`;
            }
            if (isAuthor) {
                actionBtns += `<button class="btn green" onclick="confirmDone('${p.id}')">✅ Выполнено</button>`;
                actionBtns += `<button class="btn secondary" onclick="reopenPost('${p.id}')">Сброс</button>`;
            }
        } else if (isReview) {
            if (isAuthor || isTaker || user.isAdmin) {
                actionBtns += `<button class="btn" onclick="openChat('${p.id}', '${escapeHtml(p.title)}')">💬 Чат</button>`;
            }
            if (isAuthor) {
                actionBtns += `<button class="btn green" onclick="confirmDone('${p.id}')">✅ Подтвердить</button>`;
                actionBtns += `<button class="btn danger" onclick="rejectProof('${p.id}')">❌ Отклонить</button>`;
            } else {
                actionBtns += `<button class="btn taken">⏳ На проверке у заказчика</button>`;
            }
        } else if (isDisputed) {
            if (isAuthor || isTaker || user.isAdmin) {
                actionBtns += `<button class="btn" onclick="openChat('${p.id}', '${escapeHtml(p.title)}')">💬 Лог чата</button>`;
            }
            if (user.isAdmin) {
                actionBtns += `<button class="btn danger" onclick="resolveDispute('${p.id}', true)">⚖️ Наказать</button>`;
                actionBtns += `<button class="btn secondary" onclick="resolveDispute('${p.id}', false)">⚖️ Оправдать</button>`;
            } else {
                actionBtns += `<button class="btn taken">⚠️ Спор на проверке</button>`;
            }
        } else if (p.status === 'done') {
            actionBtns += `<button class="btn taken">✔ Выполнено (${escapeHtml(p.taken_by)})</button>`;
        }

        if (p.status === 'open' && !p.is_pinned && (isAuthor || user.isAdmin)) {
            actionBtns += `<button class="btn gold" onclick="pinPost('${p.id}', ${user.isAdmin})">${user.isAdmin ? '⭐ ТОП' : '⭐ ТОП (40 HC)'}</button>`;
        }

        if (user.isAdmin || (isAuthor && p.status === 'open')) {
            actionBtns += `<button class="btn danger" onclick="deletePost('${p.id}')">🗑️</button>`;
        }

        return `
            <div class="card ${p.post_type === 'quest' ? 'quest' : 'market'} ${p.is_pinned ? 'pinned' : ''} ${isDisputed ? 'disputed' : ''}">
                <div class="card-top">
                    <span class="badge ${p.post_type === 'quest' ? 'quest' : 'market'}">
                        ${p.post_type === 'quest' ? '🎯 Задание' : '🛒 Бартер'} • ${escapeHtml(p.category)}
                    </span>
                    <div>
                        ${isDisputed ? '<span class="dispute-tag">⚠️ СПОР</span>' : (p.is_pinned ? '<span class="pin-tag">⭐ ТОП</span>' : `<span class="timer-tag">${formatRemaining(p.expires_at)}</span>`)}
                    </div>
                </div>
                <h3>${escapeHtml(p.title)}</h3>
                <p>${escapeHtml(p.description)}</p>
                ${proofHtml}
                <div class="card-author">
                    <span>
                        Позывной: <b>${escapeHtml(p.author_name)}</b>
                        ${p.author_verified ? '✅' : ''}
                        ${p.author_scammer ? '<span class="scam-pill">🤡 Кидала</span>' : ''}
                        ${p.author_grade ? '(' + escapeHtml(p.author_grade) + ')' : ''}
                    </span>
                    <button class="report-btn" onclick="reportPost('${p.id}')" title="Жалоба">🚩</button>
                </div>
                <div class="meta">
                    <span class="reward">💎 ${escapeHtml(p.reward)}</span>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">${actionBtns}</div>
                </div>
            </div>
        `;
    }).join('');
}
function openProofModal(postId) {
    activeProofPostId = postId;
    document.getElementById('proof-link').value = '';
    document.getElementById('proof-note').value = '';
    document.getElementById('proof-modal').style.display = 'flex';
}

function closeProofModal() {
    activeProofPostId = null;
    document.getElementById('proof-modal').style.display = 'none';
}

async function submitProof() {
    if (!activeProofPostId) return;
    const link = document.getElementById('proof-link').value.trim();
    const note = document.getElementById('proof-note').value.trim();

    if (!link || !link.startsWith('http')) {
        return alert('Вставь корректную ссылку на видео-пруф (начинающуюся с https://)!');
    }

    await db.ref('posts/' + activeProofPostId).update({
        status: 'review',
        proof_url: link,
        proof_note: note
    });

    closeProofModal();
    alert('Видео-отчёт отправлен заказчику на проверку!');
}

async function rejectProof(id) {
    if (!confirm('Отклонить видео-отчёт и вернуть задание на доработку исполнителю?')) return;
    await db.ref('posts/' + id).update({
        status: 'taken',
        proof_url: '',
        proof_note: ''
    });
}

async function votePoll(id, optionNum) {
    const user = getUser();
    const post = allPostsCache.find(p => p.id === id);
    if (!post) return;

    const uKey = safeKey(user.username);
    if (post.voters && post.voters[uKey]) return alert('Ты уже голосовал здесь!');

    const updates = {};
    updates[`voters/${uKey}`] = optionNum;
    updates[`votes${optionNum}`] = (post[`votes${optionNum}`] || 0) + 1;
    await db.ref('posts/' + id).update(updates);

    const today = new Date().toDateString();
    let daily = JSON.parse(localStorage.getItem('daily_poll_bonus') || '{"date":"","count":0}');
    if (daily.date !== today) daily = { date: today, count: 0 };

    if (daily.count < 3) {
        daily.count += 1;
        localStorage.setItem('daily_poll_bonus', JSON.stringify(daily));
        user.coins += 5;
        saveUser(user);
        await db.ref('users/' + uKey + '/coins').set(user.coins);
    }
}
async function takePost(id) {
    const user = getUser();
    const post = allPostsCache.find(p => p.id === id);
    if (!post || post.status !== 'open') return;
    if (post.author_name === user.username) return alert('Нельзя брать своё задание!');

    const pairKey = `pair_${safeKey(post.author_name)}`;
    const lastPair = Number(localStorage.getItem(pairKey) || 0);
    if (!user.isAdmin && Date.now() - lastPair < 86400000) {
        return alert('Антифарм: брать задания у одного автора можно 1 раз в 24 часа.');
    }

    if (!confirm('Берёшь задание? После выполнения нажми «📹 Сдать отчёт» со ссылкой на видео.')) return;

    await db.ref('posts/' + id).update({
        status: 'taken',
        taken_by: user.username
    });

    localStorage.setItem(pairKey, Date.now());
    openChat(id, post.title);
}

async function confirmDone(id) {
    const post = allPostsCache.find(p => p.id === id);
    if (!post || !['taken', 'review'].includes(post.status)) return;
    if (!confirm(`Подтвердить выполнение от ${post.taken_by} и перевести награду?`)) return;

    await db.ref('posts/' + id).update({ status: 'done' });

    if (post.is_barter && post.escrow_hc > 0) {
        const authorKey = safeKey(post.author_name);
        const aSnap = await db.ref('users/' + authorKey + '/coins').once('value');
        await db.ref('users/' + authorKey + '/coins').set((aSnap.val() || 0) + post.escrow_hc);
        await syncUserFromDB();
    }

    const takerKey = safeKey(post.taken_by);
    const snap = await db.ref('users/' + takerKey).once('value');
    const takerData = snap.val();

    if (takerData) {
        const payout = post.is_barter ? 5 : Math.max(1, Math.floor((post.escrow_hc || 10) * 0.9));
        const newCompleted = (takerData.completed || 0) + 1;
        const updates = {
            coins: (takerData.coins || 0) + payout,
            karma: (takerData.karma || 0) + 15,
            completed: newCompleted
        };

        if (newCompleted >= 2 && !takerData.friendInvite) {
            const newCode = 'SCH-' + Math.floor(1000 + Math.random() * 9000);
            await db.ref('invites/' + newCode).set(true);
            updates.friendInvite = newCode;
        }

        await db.ref('users/' + takerKey).update(updates);
    }

    alert('Выполнение подтверждено! Награда переведена.');
}

async function reopenPost(id) {
    if (!confirm('Исполнитель слился? Вернуть задание в ленту?')) return;
    await db.ref('posts/' + id).update({
        status: 'open',
        taken_by: '',
        proof_url: '',
        proof_note: ''
    });
}

async function openDispute() {
    if (!activeChatPostId) return;
    if (!confirm('Открыть спор? Заказчик не сможет отменить задание, а админ проверит пруфы и чат.')) return;
    await db.ref('posts/' + activeChatPostId).update({ status: 'disputed' });
    alert('Спор передан админу!');
    closeChat();
}

async function resolveDispute(id, punishAuthor) {
    const post = allPostsCache.find(p => p.id === id);
    if (!post) return;

    const authorKey = safeKey(post.author_name);
    const takerKey = safeKey(post.taken_by);

    if (punishAuthor) {
        const tSnap = await db.ref('users/' + takerKey + '/coins').once('value');
        await db.ref('users/' + takerKey + '/coins').set((tSnap.val() || 0) + (post.escrow_hc || 15));

        const aSnap = await db.ref('users/' + authorKey).once('value');
        const aData = aSnap.val() || {};
        await db.ref('users/' + authorKey).update({
            coins: 0,
            karma: Math.max(0, (aData.karma || 0) - 30),
            isScammer: true
        });
        alert(`Заказчик ${post.author_name} помечен как «Кидала», награда отдана исполнителю.`);
    } else {
        const aSnap = await db.ref('users/' + authorKey + '/coins').once('value');
        await db.ref('users/' + authorKey + '/coins').set((aSnap.val() || 0) + (post.escrow_hc || 0));
        alert('Спор закрыт в пользу заказчика.');
    }

    await db.ref('posts/' + id).update({ status: 'done' });
    await syncUserFromDB();
}

async function pinPost(id, isFreeAdmin) {
    const user = getUser();
    if (!isFreeAdmin) {
        if (user.coins < 40) return alert('Нужно 40 HC!');
        if (!confirm('Поднять пост в золотой ТОП за 40 HC?')) return;
        user.coins -= 40;
        saveUser(user);
        await db.ref('users/' + safeKey(user.username) + '/coins').set(user.coins);
    }
    await db.ref('posts/' + id).update({ is_pinned: true });
}

async function deletePost(id) {
    const post = allPostsCache.find(p => p.id === id);
    if (!confirm('Удалить публикацию?')) return;

    if (post && post.escrow_hc > 0 && post.status === 'open') {
        const authorKey = safeKey(post.author_name);
        const snap = await db.ref('users/' + authorKey + '/coins').once('value');
        await db.ref('users/' + authorKey + '/coins').set((snap.val() || 0) + post.escrow_hc);
        await syncUserFromDB();
    }

    await db.ref('posts/' + id).remove();
    await db.ref('chats/' + id).remove();
}

async function reportPost(id) {
    const user = getUser();
    if (!confirm('Отправить жалобу? При 3 жалобах пост скроется.')) return;
    await db.ref(`posts/${id}/reports/${safeKey(user.username)}`).set(true);
    alert('Жалоба отправлена.');
}
function openChat(postId, title) {
    activeChatPostId = postId;
    document.getElementById('chat-title').innerText = title;
    document.getElementById('chat-modal').style.display = 'flex';
    const user = getUser();
    const post = allPostsCache.find(p => p.id === postId);

    const disputeBtn = document.getElementById('dispute-btn');
    if (post && post.taken_by === user.username && ['taken', 'review'].includes(post.status)) {
        disputeBtn.style.display = 'inline-block';
    } else {
        disputeBtn.style.display = 'none';
    }

    db.ref('chats/' + postId).off();
    db.ref('chats/' + postId).on('value', (snap) => {
        const msgs = Object.values(snap.val() || {});
        const box = document.getElementById('chat-messages');
        if (!msgs.length) {
            box.innerHTML = '<p style="text-align:center; color:#8395a7; font-size:12px; margin-top:20px;">Анонимный канал связи.</p>';
            return;
        }
        box.innerHTML = msgs.map(m => `
            <div class="chat-msg ${m.sender === user.username ? 'mine' : ''}">
                <span>${escapeHtml(m.sender)}</span>
                ${escapeHtml(m.text)}
            </div>
        `).join('');
        box.scrollTop = box.scrollHeight;
    });
}

function closeChat() {
    if (activeChatPostId) db.ref('chats/' + activeChatPostId).off();
    activeChatPostId = null;
    document.getElementById('chat-modal').style.display = 'none';
}

async function sendChatMessage() {
    if (!activeChatPostId) return;
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    if (!text) return;

    if (BANNED_WORDS.some(w => text.toLowerCase().includes(w))) {
        return alert('Заблокировано фильтром.');
    }

    const user = getUser();
    input.value = '';
    await db.ref('chats/' + activeChatPostId).push({
        sender: user.username,
        text,
        ts: Date.now()
    });
}

async function loadLeaderboard() {
    const board = document.getElementById('leaderboard');
    board.innerHTML = '<p style="text-align:center; color:#8395a7;">Загрузка...</p>';

    const snap = await db.ref('users').once('value');
    const users = Object.values(snap.val() || {})
        .filter(u => !u.banned)
        .sort((a, b) => (b.karma || 0) - (a.karma || 0))
        .slice(0, 15);

    board.innerHTML = users.map((u, idx) => `
        <div class="leader-row">
            <div>
                <b class="${u.nickStyle || ''}">#${idx + 1} ${escapeHtml(u.username)}</b>
                ${u.verified ? '✅' : ''}
                ${u.isScammer ? '<span class="scam-pill">🤡 Кидала</span>' : ''}
                <div style="font-size:11px; color:#a29bfe;">${getRank(u.karma || 0)}</div>
            </div>
            <div style="font-weight:700; color:#00b894;">${u.karma || 0} респекта</div>
        </div>
    `).join('');
}

function renderShop() {
    const user = getUser();
    const shop = document.getElementById('shop-view');
    shop.innerHTML = `
        <div class="shop-item">
            <div>
                <b>✨ Неоновый позывной</b>
                <div style="font-size:12px; color:#8395a7;">Бирюзовое свечение ника</div>
            </div>
            <button class="btn ${user.nickStyle === 'neon-nick' ? 'taken' : ''}" onclick="buyItem('neon', 50)">
                ${user.nickStyle === 'neon-nick' ? 'Активно' : '50 HC'}
            </button>
        </div>
        <div class="shop-item">
            <div>
                <b>🩸 Кровавый позывной</b>
                <div style="font-size:12px; color:#8395a7;">Опасная красная подсветка ника</div>
            </div>
            <button class="btn ${user.nickStyle === 'crimson-nick' ? 'taken' : ''}" onclick="buyItem('crimson', 65)">
                ${user.nickStyle === 'crimson-nick' ? 'Активно' : '65 HC'}
            </button>
        </div>
        <div class="shop-item">
            <div>
                <b>👑 Титул «Легенда теней»</b>
                <div style="font-size:12px; color:#8395a7;">Золотая подпись под твоим ником</div>
            </div>
            <button class="btn ${user.customTitle === 'Легенда теней' ? 'taken' : ''}" onclick="buyItem('title', 110)">
                ${user.customTitle === 'Легенда теней' ? 'Куплено' : '110 HC'}
            </button>
        </div>
        <div class="shop-item">
            <div>
                <b>🥷 Инкогнито-щит</b>
                <div style="font-size:12px; color:#8395a7;">Скрывает твою параллель в профиле и постах</div>
            </div>
            <button class="btn ${user.hideGrade ? 'taken' : ''}" onclick="buyItem('stealth', 45)">
                ${user.hideGrade ? 'Активно' : '45 HC'}
            </button>
        </div>
        <div class="shop-item">
            <div>
                <b>🎭 Смена позывного</b>
                <div style="font-size:12px; color:#8395a7;">Новый ник с сохранением баланса</div>
            </div>
            <button class="btn" onclick="buyItem('rename', 30)">30 HC</button>
        </div>
    `;
}

async function buyItem(item, price) {
    const user = getUser();
    if (user.coins < price) return alert(`Не хватает HC! Нужно ${price} HC.`);

    const oldKey = safeKey(user.username);

    if (item === 'rename') {
        const newName = prompt('Введи новый позывной:');
        if (!newName || !newName.trim()) return;
        const cleanName = newName.trim();
        const newKey = safeKey(cleanName);
        const check = await db.ref('users/' + newKey).once('value');
        if (check.exists()) return alert('Позывной занят!');

        user.coins -= price;
        user.username = cleanName;
        await db.ref('users/' + oldKey).remove();
        await db.ref('users/' + newKey).set(user);
        saveUser(user);
        renderShop();
        return alert('Позывной изменён!');
    }

    if (!confirm(`Купить за ${price} HC?`)) return;
    user.coins -= price;
    if (item === 'neon') user.nickStyle = 'neon-nick';
    if (item === 'crimson') user.nickStyle = 'crimson-nick';
    if (item === 'title') user.customTitle = 'Легенда теней';
    if (item === 'stealth') user.hideGrade = true;

    saveUser(user);
    await db.ref('users/' + oldKey).update({
        coins: user.coins,
        nickStyle: user.nickStyle,
        customTitle: user.customTitle,
        hideGrade: user.hideGrade
    });
    renderShop();
}

async function openAdminModal() {
    document.getElementById('admin-modal').style.display = 'flex';
    const snap = await db.ref('users').once('value');
    const users = Object.values(snap.val() || {});
    document.getElementById('adm-users-count').innerText = users.length;
    document.getElementById('adm-users-list').innerHTML = users.map(u => `
        <div class="adm-user-row">
            <div>
                <b>${escapeHtml(u.username)}</b> ${u.verified ? '✅' : ''} ${u.isScammer ? '🤡' : ''} ${u.banned ? '🚫' : ''}
                <div style="color:#8395a7; font-size:11px;">${u.coins || 0} HC • ${u.karma || 0} респекта</div>
            </div>
            <button class="btn secondary" onclick="document.getElementById('adm-target-nick').value='${escapeHtml(u.username)}'">Выбрать</button>
        </div>
    `).join('');
}

function closeAdminModal() {
    document.getElementById('admin-modal').style.display = 'none';
}

async function generateAdminInvite() {
    const code = 'SCH-' + Math.floor(1000 + Math.random() * 9000);
    await db.ref('invites/' + code).set(true);
    navigator.clipboard.writeText(code);
    alert(`Инвайт ${code} создан и скопирован!`);
}

async function generateBatchInvites() {
    const codes = [];
    for (let i = 0; i < 5; i++) {
        const code = 'SCH-' + Math.floor(1000 + Math.random() * 9000);
        await db.ref('invites/' + code).set(true);
        codes.push(code);
    }
    const text = codes.join('\n');
    navigator.clipboard.writeText(text);
    alert(`Создано и скопировано 5 инвайтов:\n${text}`);
}

async function adminModifyUser(field) {
    const nick = document.getElementById('adm-target-nick').value.trim();
    const amount = Number(document.getElementById('adm-amount').value);
    if (!nick || !amount) return alert('Выбери игрока и введи число!');

    const uKey = safeKey(nick);
    const snap = await db.ref('users/' + uKey).once('value');
    if (!snap.exists()) return alert('Игрок не найден!');

    const cur = snap.val()[field] || 0;
    const next = Math.max(0, cur + amount);
    await db.ref(`users/${uKey}/${field}`).set(next);
    alert(`Готово! Теперь у ${nick}: ${next} ${field === 'coins' ? 'HC' : 'респекта'}`);
    openAdminModal();
}

async function adminToggleFlag(flag) {
    const nick = document.getElementById('adm-target-nick').value.trim();
    if (!nick) return alert('Сначала выбери игрока из списка!');

    const uKey = safeKey(nick);
    const snap = await db.ref('users/' + uKey).once('value');
    if (!snap.exists()) return alert('Игрок не найден!');

    const nextVal = !snap.val()[flag];
    await db.ref(`users/${uKey}/${flag}`).set(nextVal);
    alert(`Статус обновлён для ${nick}!`);
    openAdminModal();
}

async function init() {
    const user = getUser();
    if (!user) {
        document.getElementById('auth-view').style.display = 'block';
    } else {
        document.getElementById('main-view').style.display = 'block';
        updateProfileUI();
        await syncUserFromDB();
        startRealtimeFeed();
    }
}

init();
