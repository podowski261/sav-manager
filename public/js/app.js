const API_BASE = '';
const user = localStorage.getItem('savUserName');
const role = localStorage.getItem('savUserRole');

if (!user && !window.location.href.includes('login.html')) window.location.href = '/login.html';

document.addEventListener('DOMContentLoaded', () => {
  if(document.getElementById('current-user')) document.getElementById('current-user').textContent = user;
  if (role === 'ADMIN') { const linkUsers = document.getElementById('link-users'); if (linkUsers) linkUsers.classList.remove('d-none'); }
  const btnLogout = document.getElementById('btn-logout');
  if (btnLogout) btnLogout.addEventListener('click', () => { localStorage.clear(); window.location.href = '/login.html'; });
  checkNotifs();
});

async function checkNotifs() {
  const badge = document.getElementById('notif-badge');
  if(!badge) return;
  try {
    const res = await fetch('/notifications');
    const list = await res.json();
    if (list.length > 0) {
      badge.textContent = list.length; badge.classList.remove('d-none');
      const container = document.getElementById('notif-list');
      if(container) container.innerHTML = list.map(n => `<div class="alert alert-${n.type} small mb-2 border-0 rounded-0" style="cursor:pointer; background:#222; color:#fff; border:1px solid #444" onclick="location.href='/interventions.html'"><i class="bi bi-info-circle-fill"></i> ${n.msg}</div>`).join('');
    }
  } catch(e) {}
}
window.showNotifs = () => new bootstrap.Modal(document.getElementById('notifModal')).show();
window.toggleChat = () => { document.getElementById('chat-drawer').classList.toggle('open'); loadMessages(); };
async function loadMessages() {
  const box = document.getElementById('chat-box'); if(!box) return;
  const res = await fetch('/messages'); const msgs = await res.json();
  box.innerHTML = msgs.map(m => { const isMe = m.sender === user; return `<div class="msg-bubble ${isMe ? 'me' : 'other'}"><strong>${m.sender}</strong>: ${m.content}</div>`; }).join('');
  box.scrollTop = box.scrollHeight;
}
const chatForm = document.getElementById('chat-form');
if (chatForm) {
  chatForm.addEventListener('submit', async (e) => {
    e.preventDefault(); const input = document.getElementById('chat-input');
    const fd = new FormData(); fd.append('sender', user); fd.append('content', input.value);
    await fetch('/messages', { method: 'POST', body: fd }); input.value = ''; loadMessages();
  });
}