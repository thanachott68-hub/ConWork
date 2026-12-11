/**
 * ConWork — Role & departments
 * Role (per person): Admin = edits everything and manages roles, departments and permissions;
 *                    Member = sees everything, edits its own work plus the features its department is given.
 * Department (per person, one each): a set of features the people in it may edit (✓) — everything else is view only.
 * The rules live in the database (cw_can_edit, row level security, cw_* functions):
 * this page only shows them and sends changes; hiding a button here is a convenience, never the guard.
 * Needs js/app.js.
 */
(function () {
    if (typeof App === 'undefined') return;

    /* the features a department can be given; the database has the same list (cw_modules) */
    const MODULES = [
        ['projects', 'โปรเจกต์'], ['tasks', 'งาน'], ['reports', 'รายงาน & KPI'], ['accounting', 'บัญชี & การเงิน'],
        ['inventory', 'คลังสินค้า'], ['contacts', 'ลูกค้า & ผู้ขาย'], ['employees', 'พนักงาน'], ['attendance', 'เวลาเข้า–ออก'], ['calendar', 'ปฏิทินทีม']
    ];
    const ROLE_TXT = { admin: 'Admin', member: 'Member' };
    /* language: follows the site's Thai / English setting (js/i18n.js); this box is data-no-i18n, so it says each line itself */
    const isEn = () => typeof i18nIsEnglish === 'function' && i18nIsEnglish();
    const L = (th, en) => (isEn() ? en : th);
    const MOD_EN = { projects: 'Projects', tasks: 'Tasks', reports: 'Reports & KPI', accounting: 'Accounting & Finance', inventory: 'Inventory', contacts: 'Customers & Suppliers', employees: 'Employees', attendance: 'Attendance', calendar: 'Team calendar' };
    const modLabel = k => { const m = MODULES.find(x => x[0] === k); return isEn() ? (MOD_EN[k] || k) : (m ? m[1] : k); };
    /* the standard departments get an English name in English mode; names people typed stay as typed */
    const DEPT_EN = { 'บัญชีและการเงิน': 'Accounting & Finance', 'ทรัพยากรบุคคล (HR)': 'Human Resources (HR)', 'จัดซื้อและคลังสินค้า': 'Purchasing & Inventory', 'ขายและการตลาด': 'Sales & Marketing', 'ปฏิบัติการและโครงการ': 'Operations & Projects', 'ธุรการ': 'Administration' };
    const dn = name => (isEn() && DEPT_EN[String(name || '').trim()]) || name;
    /* the database answers in Thai: the common refusals in English */
    const ERR_EN = { 'เฉพาะ Admin เท่านั้นที่เปลี่ยน role ได้': 'Only an Admin can change roles', 'เปลี่ยน role ของตัวเองไม่ได้': 'You cannot change your own role', 'ผู้สร้างทีมเป็น Admin เสมอ': 'The team creator is always an Admin', 'เฉพาะ Admin เท่านั้นที่กำหนดแผนกได้': 'Only an Admin can set departments', 'เฉพาะ Admin เท่านั้นที่จัดการแผนกได้': 'Only an Admin can manage departments', 'เฉพาะ Admin เท่านั้นที่กำหนดสิทธิ์ได้': 'Only an Admin can set permissions', 'แผนกไม่ถูกต้องหรือถูกปิดใช้งาน': 'This department does not exist or is turned off', 'กรุณาตั้งชื่อแผนก': 'Please name the department', 'มีแผนกชื่อนี้อยู่แล้ว': 'A department with this name already exists', 'ไม่พบแผนก': 'Department not found', 'แผนกปลายทางไม่ถูกต้อง': 'The department to move people to is not valid' };
    const isAdminRole = r => r === 'admin' || r === 'head' || r === 'deputy';
    /* the features the app already checks (App.hasPermission) and the module each belongs to */
    const FEATURE_MODULE = {
        'สร้างโปรเจกต์': 'projects', 'แก้ไขโปรเจกต์': 'projects', 'ลบโปรเจกต์': 'projects',
        'สร้างหัวข้องาน': 'tasks', 'แก้ไขงาน': 'tasks', 'ลบงาน': 'tasks', 'มอบหมายงาน': 'tasks', 'ตรวจงาน': 'tasks',
        'เพิ่มพนักงาน': 'employees', 'แก้ไขพนักงาน': 'employees', 'ลบพนักงาน': 'employees', 'รีเซ็ตรหัสผ่าน': 'employees',
        'ตั้งค่าระบบ': 'settings', 'จัดการสิทธิ์': 'settings', 'ดูงานทั้งหมด': 'view'
    };

    const esc = t => App._esc(t);
    const sb = () => { const s = window.conworkSupabase; return s && s.isAvailable && s.isAvailable() ? s.client : null; };
    const team = () => { const id = App.state.currentUser && App.state.currentUser.workspaceId; return id && !/^W-/.test(String(id)) ? String(id) : null; };
    const live = () => !!(team() && sb());
    const errText = e => { const t = (e && (e.message || e.error_description || e.details)) || String(e || L('เกิดข้อผิดพลาด', 'Something went wrong')); return isEn() ? (ERR_EN[t] || t) : t; };
    async function rpc(name, args) {
        const c = sb(); if (!c) throw new Error(L('ยังไม่ได้เชื่อมต่อฐานข้อมูล', 'Not connected to the database'));
        const { data, error } = await c.rpc(name, args);
        if (error) throw error;
        return data;
    }
    /* edit = ✓ (everyone in the department may edit that section); anything else = ดูอย่างเดียว */
    const canEditLevel = lv => lv === 'edit' || lv === 'edit_dept';

    const R = { data: null, access: null, draft: {}, error: '' };

    /* ---------- what I may do (from the server) ---------- */
    async function loadAccess() {
        const id = team(); if (!id || !sb()) { R.access = null; return null; }
        try { R.access = await rpc('cw_my_access', { p_company: id }); } catch (e) { R.access = null; }
        return R.access;
    }
    const origHas = App.hasPermission.bind(App);
    App.hasPermission = function (feature) {
        const a = R.access, mod = FEATURE_MODULE[feature];
        if (!a || !(a.role || a.rank) || !mod) return origHas(feature);
        if (isAdminRole(a.role || a.rank)) return true;
        if (mod === 'view') return true;          // every member sees everything
        if (mod === 'settings') return false;     // team settings: Admin only
        const m = a.modules && a.modules[mod];
        if (m && m.can_edit) return true;
        /* work the person created or was given still opens; the database checks the item itself */
        if (mod === 'tasks' || mod === 'projects') {
            const list = typeof mockProjects !== 'undefined' ? mockProjects : [];
            const p = App.state.currentProject && list.find(x => x.id === App.state.currentProject);
            if (p && String(p.ownerId) === String(App.state.currentUser.id)) return true;
            return feature === 'แก้ไขงาน';
        }
        return false;
    };
    App.cwAccess = () => R.access;
    /* บัญชี & งบ: a department ticked for it gets the same editing screens as the team's leaders (the database checks the same rule) */
    if (typeof Accounting !== 'undefined' && Accounting.isAdmin) {
        const origAccAdmin = Accounting.isAdmin.bind(Accounting);
        Accounting.isAdmin = function () {
            const m = R.access && R.access.modules && R.access.modules.accounting;
            return origAccAdmin() || !!(m && m.can_edit);
        };
    }

    /* ---------- page ---------- */
    /* the right column of ตั้งค่าพนักงาน; its old table was kept in this browser only and never checked */
    function mount() {
        let box = document.getElementById('cw-rbac');
        if (box) return box;
        const view = document.getElementById('view-role-settings'); if (!view) return null;
        const old = view.querySelector('#role-filter-select');
        const col = old && old.closest('.flex-1.bg-white');
        if (!col) return null;
        col.innerHTML = '';
        col.classList.remove('overflow-hidden');
        box = document.createElement('div');
        box.id = 'cw-rbac'; box.className = 'flex flex-col gap-8 min-w-0'; box.setAttribute('data-no-i18n', '');
        col.appendChild(box);
        box.addEventListener('click', onClick);
        box.addEventListener('change', onChange);
        return box;
    }
    const btn = (attr, label, kind) => `<button type="button" ${attr} class="${kind === 'primary' ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'bg-gray-100 hover:bg-gray-200 text-gray-700'} text-sm font-semibold px-4 py-1.5 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed">${label}</button>`;
    const tick = on => on
        ? '<span class="inline-flex w-6 h-6 rounded-md bg-emerald-500 text-white items-center justify-center text-xs"><i class="fa-solid fa-check"></i></span>'
        : '<span class="inline-flex w-6 h-6 rounded-md bg-gray-100 text-gray-300 items-center justify-center text-xs"><i class="fa-solid fa-minus"></i></span>';

    async function render() {
        const box = mount(); if (!box) return;
        if (!live()) { box.innerHTML = `<p class="text-sm text-gray-500">${L('เลือกทีมและเชื่อมต่อฐานข้อมูลก่อน จึงจะตั้งค่าแผนกและสิทธิ์ได้', 'Pick a team and connect to the database to set departments and permissions')}</p>`; return; }
        box.innerHTML = `<p class="text-sm text-gray-400 py-6"><i class="fa-solid fa-spinner fa-spin mr-2"></i>${L('กำลังโหลด…', 'Loading…')}</p>`;
        try {
            const [ov] = await Promise.all([rpc('cw_rbac_overview', { p_company: team() }), loadAccess()]);
            R.data = ov; R.error = ''; R.draft = {};
        } catch (e) { R.data = null; R.error = errText(e); }
        paint();
    }

    /* the Role / แผนก boxes on the left can be folded away so the permission table gets the full width (remembered in this browser) */
    const SIDE_KEY = 'cw_rbac_side_hidden';
    const sideHidden = () => { try { return localStorage.getItem(SIDE_KEY) === '1'; } catch (e) { return false; } };
    function applySide() {
        const list = document.getElementById('position-list-container');
        const side = list && list.closest('[class*="xl:w-80"]');
        if (side) side.style.display = sideHidden() ? 'none' : '';
    }

    /* the ตำแหน่ง box on the left becomes the Role box: Admin / Member, fixed, with how many people have each */
    function paintRoles() {
        const list = document.getElementById('position-list-container'); if (!list || !R.data) return;
        const card = list.closest('.bg-white');
        if (card) {
            const h = card.querySelector('h3'); if (h) h.textContent = 'Role';
            const input = document.getElementById('new-position-input'); if (input && input.parentElement) input.parentElement.style.display = 'none';
            const cap = list.previousElementSibling; if (cap && cap.querySelector('span')) cap.querySelector('span').textContent = L('สิทธิ์ตาม Role', 'What each role can do');
        }
        const members = R.data.members || [];
        const n = r => members.filter(m => (isAdminRole(m.role || m.rank) ? 'admin' : 'member') === r).length;
        const item = (dot, name, note, count) => `<div class="flex items-start justify-between gap-2 p-2.5 bg-white border border-gray-200 shadow-sm rounded-lg">
                <div class="min-w-0"><div class="flex items-center gap-2"><div class="w-2 h-2 rounded-full ${dot}"></div><span class="text-sm font-semibold text-gray-800">${name}</span></div>
                <p class="text-[11px] text-gray-500 mt-1 leading-snug">${note}</p></div>
                <em class="not-italic text-[11px] text-gray-400 shrink-0">${count} ${L('คน', count === 1 ? 'person' : 'people')}</em></div>`;
        list.innerHTML = item('bg-blue-600', 'Admin', L('แก้ไขได้ทุกอย่าง · กำหนด Role แผนก และสิทธิ์ของแผนก', 'Edits everything · sets roles, departments and department permissions'), n('admin'))
            + item('bg-gray-400', 'Member', L('ดูได้ทุกอย่าง · แก้ไขได้เฉพาะงานของตัวเองและฟีเจอร์ที่แผนกได้รับสิทธิ์', 'Sees everything · edits only their own work and the features their department is given'), n('member'));
        list.removeAttribute('draggable');
        const countEl = document.getElementById('position-total-count');
        if (countEl) countEl.textContent = L('Role มี 2 แบบ · แผนกเลือกได้ทุกคน', '2 roles · anyone can have a department');
    }

    /* the แผนก box on the left: the team's real departments, in the box's own look (other pages read the names from it) */
    function paintDepartments() {
        const list = document.getElementById('dept-list-container'); if (!list || !R.data) return;
        const can = !!R.data.can_manage, depts = R.data.departments || [];
        const inputRow = document.getElementById('new-dept-input');
        if (inputRow && inputRow.parentElement) inputRow.parentElement.style.display = can ? '' : 'none';
        list.innerHTML = depts.map(x => `<div class="dept-item flex items-center justify-between p-2.5 bg-white border border-gray-200 shadow-sm rounded-lg group hover:border-gray-300 transition-colors ${x.status === 'inactive' ? 'opacity-60' : ''}" data-dept-id="${esc(x.id)}">
                <div class="flex items-center gap-2 min-w-0">
                    <div class="w-6 h-6 rounded bg-blue-100 text-blue-600 flex items-center justify-center text-[10px] shrink-0"><i class="fa-solid fa-users"></i></div>
                    <span class="text-sm font-medium text-gray-700 pointer-events-none truncate">${esc(dn(x.name))}</span>
                    <em class="not-italic text-[11px] text-gray-400 shrink-0">${x.member_count || 0} ${L('คน', (x.member_count || 0) === 1 ? 'person' : 'people')}</em>
                </div>
                ${can ? `<div class="flex items-center gap-3 opacity-0 group-hover:opacity-100 transition-opacity"><button type="button" class="text-red-400 hover:text-red-600 transition-colors" title="${L('ลบแผนก', 'Delete department')}" onclick="App.deleteRoleDepartment(this)"><i class="fa-regular fa-trash-can"></i></button></div>` : ''}
            </div>`).join('') || `<p class="text-xs text-gray-400 px-1 py-2">${L('ยังไม่มีแผนก', 'No departments yet')}</p>`;
        const countEl = document.getElementById('dept-total-count');
        if (countEl) countEl.textContent = L(`รวม ${depts.length} แผนก`, `${depts.length} departments`);
    }

    function paint() {
        const box = mount(); if (!box) return;
        if (R.error) {
            box.innerHTML = `<div class="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg p-3">${L('โหลดไม่สำเร็จ', 'Could not load')}: ${esc(R.error)}</div><div>${btn('data-rb="reload"', L('ลองอีกครั้ง', 'Try again'))}</div>`;
            return;
        }
        paintDepartments(); paintRoles(); applySide();
        const d = R.data, can = !!d.can_manage, depts = d.departments || [], members = d.members || [];
        const me = String(App.state.currentUser && App.state.currentUser.id);

        /* permission table: rows = ตำแหน่ง/แผนก, columns = sections; ✓ = may edit, empty = ดูอย่างเดียว */
        const lockRow = label => `<tr class="border-t border-gray-100 bg-blue-50/40"><td class="py-2.5 pr-3 text-sm font-semibold text-gray-800 whitespace-nowrap">${label}<div class="text-[11px] font-normal text-gray-400">${L('ตาม Role · ล็อก', 'By role · locked')}</div></td>${MODULES.map(() => `<td class="py-2.5 px-1 text-center">${tick(true)}</td>`).join('')}</tr>`;
        const deptRow = x => {
            const perms = Object.assign({}, x.permissions || {}, R.draft[x.id] || {});
            const off = x.status === 'inactive';
            return `<tr class="border-t border-gray-100 ${off ? 'opacity-60' : ''}"><td class="py-2.5 pr-3 text-sm font-semibold text-gray-800 whitespace-nowrap">${esc(dn(x.name))}${off ? `<div class="text-[11px] font-normal text-gray-400">${L('ปิดใช้งาน', 'Turned off')}</div>` : ''}</td>${MODULES.map(([k]) => {
                const on = canEditLevel(perms[k]);
                const changed = R.draft[x.id] && (k in R.draft[x.id]);
                return `<td class="py-2.5 px-1 text-center">${can
                    ? `<label class="inline-flex items-center justify-center w-9 h-9 rounded-lg cursor-pointer hover:bg-gray-50 ${changed ? 'ring-2 ring-blue-400' : ''}"><input type="checkbox" data-rb-perm="${esc(x.id)}" data-mod="${k}" class="w-5 h-5 accent-emerald-600 cursor-pointer"${on ? ' checked' : ''}></label>`
                    : tick(on)}</td>`;
            }).join('')}</tr>`;
        };
        const nDraft = Object.values(R.draft).reduce((n, o) => n + Object.keys(o).length, 0);
        const matrix = `<div>
            <div class="flex flex-wrap items-center justify-between gap-3 mb-4 border-b border-gray-100 pb-4">
                <h3 class="font-bold text-gray-800 text-lg">${L('สิทธิ์การใช้งาน ( Permission )', 'Permissions')}</h3>
                <div class="flex flex-wrap items-center gap-2">${btn('data-rb="toggle-side"', sideHidden() ? '<i class="fa-solid fa-table-columns mr-1"></i>' + L('แสดง Role / แผนก', 'Show roles / departments') : '<i class="fa-solid fa-up-right-and-down-left-from-center mr-1"></i>' + L('ซ่อน Role / แผนก', 'Hide roles / departments'))}${can ? btn('data-rb="audit"', '<i class="fa-solid fa-clock-rotate-left mr-1"></i>' + L('ประวัติการเปลี่ยนแปลง', 'Change history')) : ''}</div>
            </div>
            ${can ? '' : `<p class="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 mb-3"><i class="fa-solid fa-lock mr-1"></i>${L('ดูได้อย่างเดียว: เฉพาะ Admin ที่แก้ไขสิทธิ์ได้', 'View only: only an Admin can change permissions')}</p>`}
            <div class="overflow-x-auto"><table class="w-full"><thead><tr class="text-xs text-gray-500"><th class="text-left font-semibold pb-2 pr-3 whitespace-nowrap">${L('Role / แผนก', 'Role / department')}</th>${MODULES.map(([k], i) => `<th class="font-semibold pb-2 px-2 whitespace-nowrap">${i + 1}. ${modLabel(k)}</th>`).join('')}</tr></thead>
            <tbody>${lockRow('Admin')}${depts.map(deptRow).join('') || `<tr><td colspan="${MODULES.length + 1}" class="py-5 text-center text-sm text-gray-400 border-t border-gray-100">${L('ยังไม่มีแผนก — เพิ่มแผนกในกล่อง "แผนก" ทางซ้าย', 'No departments yet. Add one in the Departments box on the left')}</td></tr>`}</tbody></table></div>
            <p class="mt-3 text-xs text-gray-500"><span class="inline-flex align-middle mr-1">${tick(true)}</span> ${L('= แก้ไขได้ (สร้าง/แก้/ลบ/ดาวน์โหลด) · ไม่ติ๊ก = ดูอย่างเดียว · Member ทุกคนดูข้อมูลได้ทุกหมวด และแก้งานของตัวเองได้ · Member ที่ไม่มีแผนก = ดูอย่างเดียว · ตั้งค่าทีมเฉพาะ Admin', '= can edit (create / change / delete / download) · unticked = view only · every Member sees everything and can edit their own work · a Member without a department = view only · team settings: Admin only')}</p>
            ${can ? `<div class="mt-4 flex flex-wrap items-center gap-2">${btn(`data-rb="preview"${nDraft ? '' : ' disabled'}`, `${L('บันทึกสิทธิ์', 'Save permissions')}${nDraft ? ` (${nDraft})` : ''}`, 'primary')}${nDraft ? btn('data-rb="discard"', L('ยกเลิก', 'Cancel')) : ''}</div><div id="cw-rb-preview"></div>` : ''}
        </div>`;

        /* who is in which department, and their ตำแหน่ง */
        const deptOpts = sel => `<option value="">— ${L('ไม่มีแผนก', 'No department')} —</option>` + depts.filter(x => x.status === 'active' || String(x.id) === String(sel)).map(x => `<option value="${esc(x.id)}"${String(sel) === String(x.id) ? ' selected' : ''}>${esc(dn(x.name))}</option>`).join('');
        const memRows = members.map(m => {
            const self = String(m.user_id) === me;
            const role = isAdminRole(m.role || m.rank) ? 'admin' : 'member';
            const roleCell = can && !self && !m.is_creator
                ? `<select data-rb-rank="${esc(m.user_id)}" class="border border-gray-200 rounded-lg px-2 py-1 text-sm">${['admin', 'member'].map(v => `<option value="${v}"${v === role ? ' selected' : ''}>${ROLE_TXT[v]}</option>`).join('')}</select>`
                : `<span class="text-sm font-semibold ${role === 'admin' ? 'text-blue-700' : 'text-gray-700'}">${ROLE_TXT[role]}${m.is_creator ? ' · ' + L('ผู้สร้างทีม', 'team creator') : ''}</span>`;
            const deptCell = can
                ? `<select data-rb-dept="${esc(m.user_id)}" class="border border-gray-200 rounded-lg px-2 py-1 text-sm max-w-[13rem]">${deptOpts(m.department_id)}</select>`
                : `<span class="text-sm text-gray-700">${esc(dn((depts.find(x => String(x.id) === String(m.department_id)) || {}).name) || '—')}</span>`;
            return `<tr class="border-t border-gray-100"><td class="py-2 pr-3"><div class="text-sm font-medium text-gray-800">${esc(m.name)}${self ? ` <span class="text-xs text-gray-400">(${L('คุณ', 'you')})</span>` : ''}</div><div class="text-xs text-gray-400">${esc(m.email || '')}</div></td><td class="py-2 pr-3">${roleCell}</td><td class="py-2">${deptCell}</td></tr>`;
        }).join('');
        const people = `<div>
            <div class="mb-3"><h3 class="font-bold text-gray-800">${L('Role และแผนกของสมาชิก', "Members' roles and departments")}</h3>
            <p class="text-xs text-gray-500 mt-0.5">${L('เลือก Role (Admin / Member) และแผนกให้แต่ละคน · 1 คนอยู่ได้ 1 แผนก · ผู้สร้างทีมเป็น Admin เสมอ · เปลี่ยน Role ของตัวเองไม่ได้', 'Pick a role (Admin / Member) and a department for each person · one department per person · the team creator is always an Admin · you cannot change your own role')}</p></div>
            <div class="overflow-x-auto"><table class="w-full min-w-[480px]"><thead><tr class="text-xs text-gray-500 text-left"><th class="font-semibold pb-2">${L('สมาชิก', 'Member')}</th><th class="font-semibold pb-2">Role</th><th class="font-semibold pb-2">${L('แผนก', 'Department')}</th></tr></thead><tbody>${memRows || '<tr><td colspan="3" class="py-4 text-center text-sm text-gray-400">ยังไม่มีสมาชิก</td></tr>'}</tbody></table></div>
        </div>`;

        box.innerHTML = matrix + people + '<div id="cw-rb-audit"></div>';
    }

    function toast(msg, ok) {
        const t = document.createElement('div');
        t.className = `fixed bottom-6 left-1/2 -translate-x-1/2 z-[700] px-4 py-2.5 rounded-xl shadow-lg text-sm font-semibold ${ok === false ? 'bg-red-600 text-white' : 'bg-gray-900 text-white'}`;
        t.setAttribute('data-no-i18n', '');
        t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 3200);
    }
    async function act(button, job, okMsg) {
        if (button) button.disabled = true;
        try { await job(); toast(okMsg || L('บันทึกแล้ว', 'Saved')); await render(); App._loadData && App._loadData(); }
        catch (e) { toast(errText(e), false); if (button) button.disabled = false; paint(); }
    }

    /* ---------- the แผนก box: add / delete go to the database ---------- */
    const origAddDept = App.addRoleDepartment && App.addRoleDepartment.bind(App);
    App.addRoleDepartment = function () {
        if (!live() || !R.data) return origAddDept && origAddDept();
        const input = document.getElementById('new-dept-input');
        const name = input ? input.value.trim() : '';
        if (!name) return;
        if ((R.data.departments || []).some(x => x.name.trim().toLowerCase() === name.toLowerCase())) { toast(L('แผนกนี้มีอยู่แล้ว', 'This department already exists'), false); return; }
        act(null, async () => { await rpc('cw_save_department', { p_company: team(), p_id: null, p_name: name, p_description: null, p_head: null }); if (input) input.value = ''; }, L('เพิ่มแผนกแล้ว — ติ๊กสิทธิ์ในตารางทางขวาได้เลย', 'Department added. Tick its rights in the table on the right'));
    };
    const origDelDept = App.deleteRoleDepartment && App.deleteRoleDepartment.bind(App);
    App.deleteRoleDepartment = function (b) {
        const item = b && b.closest('.dept-item'), id = item && item.getAttribute('data-dept-id');
        if (!live() || !R.data || !id) return origDelDept && origDelDept(b);
        const depts = R.data.departments || [], x = depts.find(y => String(y.id) === id); if (!x) return;
        let moveTo = null;
        if (x.member_count > 0) {
            const others = depts.filter(y => y.id !== x.id && y.status === 'active');
            if (!others.length) { toast(L(`แผนก "${x.name}" ยังมีสมาชิก ${x.member_count} คน ย้ายสมาชิกออกหรือเพิ่มแผนกอื่นก่อน`, `"${dn(x.name)}" still has ${x.member_count} member(s). Move them out or add another department first`), false); return; }
            const pick = prompt(L(`แผนก "${x.name}" มีสมาชิก ${x.member_count} คน\nพิมพ์เลขแผนกที่จะย้ายสมาชิกไป:\n`, `"${dn(x.name)}" has ${x.member_count} member(s)\nType the number of the department to move them to:\n`) + others.map((y, i) => `${i + 1}. ${dn(y.name)}`).join('\n'));
            if (pick == null) return;
            const o = others[parseInt(pick, 10) - 1]; if (!o) { toast(L('เลือกแผนกไม่ถูกต้อง', 'That department number is not valid'), false); return; }
            moveTo = o.id;
        }
        if (!confirm(L(`ลบแผนก "${x.name}" และสิทธิ์ของแผนกนี้?`, `Delete "${dn(x.name)}" and its rights?`))) return;
        act(null, () => rpc('cw_delete_department', { p_id: id, p_move_to: moveTo }), L('ลบแผนกแล้ว', 'Department deleted'));
    };

    function onChange(e) {
        const p = e.target.closest('[data-rb-perm]');
        if (p) {
            const id = p.getAttribute('data-rb-perm'), mod = p.getAttribute('data-mod');
            const dept = (R.data.departments || []).find(x => String(x.id) === id);
            const orig = canEditLevel(dept && dept.permissions && dept.permissions[mod]);
            R.draft[id] = R.draft[id] || {};
            if (p.checked === orig) delete R.draft[id][mod]; else R.draft[id][mod] = p.checked ? 'edit' : 'view';
            if (!Object.keys(R.draft[id]).length) delete R.draft[id];
            paint(); return;
        }
        const dsel = e.target.closest('[data-rb-dept]');
        if (dsel) {
            act(null, () => rpc('cw_assign_member', { p_company: team(), p_user: dsel.getAttribute('data-rb-dept'), p_department: dsel.value || null }), L('เปลี่ยนแผนกแล้ว', 'Department changed'));
            return;
        }
        const rsel = e.target.closest('[data-rb-rank]');
        if (rsel) changeRank(rsel.getAttribute('data-rb-rank'), rsel.value);
    }

    /* Role: Admin / Member */
    function changeRank(uid, to) {
        const d = R.data, m = (d.members || []).find(x => String(x.user_id) === String(uid)); if (!m) return;
        const msg = to === 'admin'
            ? L(`ตั้ง ${m.name} เป็น Admin? Admin แก้ไขได้ทุกอย่าง และจัดการ Role แผนก และสิทธิ์ได้`, `Make ${m.name} an Admin? Admins can edit everything and manage roles, departments and rights`)
            : L(`เปลี่ยน ${m.name} เป็น Member? จะแก้ไขได้เฉพาะงานของตัวเองและฟีเจอร์ที่แผนกได้รับสิทธิ์`, `Make ${m.name} a Member? They will only be able to edit their own work and the features their department is allowed`);
        if (!confirm(msg)) { paint(); return; }
        act(null, () => rpc('set_member_role', { p_company: team(), p_user: uid, p_role: to === 'admin' ? 'admin' : 'member' }), L('เปลี่ยน Role แล้ว', 'Role changed'));
    }

    function onClick(e) {
        const b = e.target.closest('[data-rb]'); if (!b) return;
        const what = b.getAttribute('data-rb');
        if (what === 'reload') return render();
        if (what === 'discard') { R.draft = {}; paint(); return; }
        if (what === 'preview') return preview();
        if (what === 'apply') {
            const jobs = Object.entries(R.draft);
            act(b, async () => { for (const [dept, perms] of jobs) await rpc('cw_set_department_permissions', { p_id: dept, p_perms: perms }); }, L('บันทึกสิทธิ์แล้ว มีผลทันที', 'Rights saved. They apply right away'));
            return;
        }
        if (what === 'audit') return audit();
        if (what === 'toggle-side') { try { localStorage.setItem(SIDE_KEY, sideHidden() ? '0' : '1'); } catch (er) { } applySide(); paint(); return; }
    }

    /* summary of the changes before saving, with a warning for wide rights */
    function preview() {
        const box = document.getElementById('cw-rb-preview'); if (!box) return;
        const depts = R.data.departments || [], wide = [];
        const lines = Object.entries(R.draft).map(([id, perms]) => {
            const x = depts.find(y => String(y.id) === id) || { name: '?', member_count: 0 };
            return Object.entries(perms).map(([mod, lv]) => {
                const label = modLabel(mod);
                if (canEditLevel(lv) && (mod === 'accounting' || mod === 'employees' || mod === 'attendance')) wide.push(`${dn(x.name)} → ${label}`);
                return `<li><b>${esc(dn(x.name))}</b> · ${esc(label)}: ${canEditLevel(lv) ? `<span class="text-emerald-700 font-semibold">${L('แก้ไขได้', 'Can edit')}</span>` : `<span class="text-gray-600 font-semibold">${L('ดูอย่างเดียว', 'View only')}</span>`} <span class="text-gray-400">(${L(`มีผลกับ ${x.member_count || 0} คน`, `affects ${x.member_count || 0} ${(x.member_count || 0) === 1 ? 'person' : 'people'}`)})</span></li>`;
            }).join('');
        }).join('');
        box.innerHTML = `<div class="mt-4 border border-blue-200 bg-blue-50 rounded-lg p-4"><div class="font-semibold text-gray-800 mb-2">${L('สรุปการเปลี่ยนแปลง', 'Summary of changes')}</div><ul class="text-sm text-gray-700 space-y-1 list-disc pl-5">${lines}</ul>
            ${wide.length ? `<div class="mt-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3"><i class="fa-solid fa-triangle-exclamation mr-1"></i>${L('สิทธิ์กว้างกว่าปกติ: ทุกคนในแผนกจะแก้ไขได้', 'Wider rights than usual: everyone in the department will be able to edit')} — ${esc(wide.join(', '))}</div>` : ''}
            <div class="mt-3 flex gap-2">${btn('data-rb="apply"', L('ยืนยันบันทึก', 'Confirm and save'), 'primary')}${btn('data-rb="discard"', L('ยกเลิก', 'Cancel'))}</div></div>`;
    }

    async function audit() {
        const box = document.getElementById('cw-rb-audit'); if (!box) return;
        const wrap = body => `<div><h3 class="font-bold text-gray-800 mb-3">${L('ประวัติการเปลี่ยนแปลง', 'Change history')} <span class="text-xs font-normal text-gray-400">${L('ล่าสุด 30 รายการ', 'latest 30')}</span></h3>${body}</div>`;
        box.innerHTML = wrap(`<p class="text-sm text-gray-400"><i class="fa-solid fa-spinner fa-spin mr-2"></i>${L('กำลังโหลด…', 'Loading…')}</p>`);
        try {
            const { data, error } = await sb().from('cw_audit_log').select('action, actor_id, target_type, target_id, before, after, created_at').eq('company_id', team()).order('created_at', { ascending: false }).limit(30);
            if (error) throw error;
            const SYS = L('ระบบ', 'System');
            const members = R.data.members || [], name = id => { const m = members.find(x => String(x.user_id) === String(id)); return m ? m.name : (id ? L('ผู้ใช้', 'User') : SYS); };
            const deptName = id => { const d = (R.data.departments || []).find(x => String(x.id) === String(id)); return d ? dn(d.name) : (id ? L('(แผนกที่ลบแล้ว)', '(deleted department)') : '—'); };
            const roleTxt = r => /admin/.test(String(r || '')) ? 'Admin' : 'Member';
            const ACT = isEn() ? { 'department.create': 'Added department', 'department.update': 'Edited department', 'department.status': 'Changed department status', 'department.delete': 'Deleted department', 'department.permissions': 'Changed department rights', 'member.assignment': 'Changed member role/department', 'migration.rbac_demote': 'Set as member (system)' } : { 'department.create': 'เพิ่มแผนก', 'department.update': 'แก้ไขแผนก', 'department.status': 'เปลี่ยนสถานะแผนก', 'department.delete': 'ลบแผนก', 'department.permissions': 'เปลี่ยนสิทธิ์แผนก', 'member.assignment': 'เปลี่ยน Role/แผนกสมาชิก', 'migration.rbac_demote': 'ปรับเป็นพนักงาน (ระบบ)' };
            const what = r => {
                if (r.target_type === 'member') {
                    const b = r.before || {}, a = r.after || {}, parts = [];
                    if (roleTxt(b.role) !== roleTxt(a.role)) parts.push(`Role ${roleTxt(b.role)} → ${roleTxt(a.role)}`);
                    if (b.department_id !== a.department_id && ('department_id' in a)) parts.push(`${L('แผนก', 'Department')} ${deptName(b.department_id)} → ${deptName(a.department_id)}`);
                    return `${esc(name(r.target_id))}: ${esc(parts.join(', '))}`;
                }
                const n = dn((r.after && r.after.name) || (r.before && r.before.name) || '');
                if (r.action === 'department.permissions') {
                    const b = (r.before && r.before.permissions) || {}, a = (r.after && r.after.permissions) || {};
                    return `${esc(n)}: ` + Object.keys(a).filter(k => canEditLevel(a[k]) !== canEditLevel(b[k])).map(k => `${esc(modLabel(k))} → ${canEditLevel(a[k]) ? L('แก้ไขได้', 'can edit') : L('ดูอย่างเดียว', 'view only')}`).join(', ');
                }
                if (r.action === 'department.update' && (r.before || {}).head_user_id !== (r.after || {}).head_user_id) return `${esc(n)}: ${L('หัวหน้า', 'Head')} ${esc(name((r.before || {}).head_user_id) === SYS ? '—' : name(r.before.head_user_id))} → ${esc(r.after.head_user_id ? name(r.after.head_user_id) : '—')}`;
                if (r.action === 'department.status') return `${esc(n)}: ${r.after && r.after.status === 'inactive' ? L('ปิดใช้งาน', 'Turned off') : L('เปิดใช้งาน', 'Turned on')}`;
                return esc(n);
            };
            const rows = (data || []).map(r => `<tr class="border-t border-gray-100 align-top"><td class="py-2 pr-3 text-xs text-gray-500 whitespace-nowrap">${new Date(r.created_at).toLocaleString(isEn() ? 'en-GB' : 'th-TH')}</td><td class="py-2 pr-3 text-sm text-gray-700 whitespace-nowrap">${esc(name(r.actor_id))}</td><td class="py-2 pr-3 text-sm font-semibold text-gray-800 whitespace-nowrap">${ACT[r.action] || esc(r.action)}</td><td class="py-2 text-sm text-gray-600">${what(r)}</td></tr>`).join('');
            box.innerHTML = wrap(rows ? `<div class="overflow-x-auto"><table class="w-full min-w-[560px]"><tbody>${rows}</tbody></table></div>` : `<p class="text-sm text-gray-400">${L('ยังไม่มีประวัติ', 'No history yet')}</p>`);
            box.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } catch (e) { box.innerHTML = wrap(`<p class="text-sm text-red-600">${L('โหลดไม่สำเร็จ', 'Could not load')}: ${esc(errText(e))}</p>`); }
    }

    /* the แผนก picked in "แก้ไขพนักงาน" is the same department as in ตั้งค่าพนักงาน */
    async function linkMemberDept(uid, deptName) {
        if (!live() || !uid) return;
        if (!R.data) try { R.data = await rpc('cw_rbac_overview', { p_company: team() }); } catch (e) { return; }
        if (!R.data.can_manage) return;
        const m = (R.data.members || []).find(x => String(x.user_id) === String(uid));
        if (!m) return;
        const dept = (R.data.departments || []).find(x => x.name.trim() === String(deptName || '').trim());
        const want = dept ? dept.id : null;
        if (String(want || '') === String(m.department_id || '')) return;
        try { await rpc('cw_assign_member', { p_company: team(), p_user: uid, p_department: want }); R.data = await rpc('cw_rbac_overview', { p_company: team() }); paintDepartments(); }
        catch (e) { toast(L('บันทึกแผนกไม่สำเร็จ: ', 'Could not save the department: ') + errText(e), false); }
    }
    if (App.submitAddMemberForm) {
        const origSubmitMember = App.submitAddMemberForm.bind(App);
        App.submitAddMemberForm = function () {
            const uid = App.state.editingMemberId, dept = (document.getElementById('am-dept') || {}).value;
            const r = origSubmitMember.apply(App, arguments);
            if (uid) Promise.resolve(r).then(() => linkMemberDept(uid, dept)).then(() => App._loadData && App._loadData());
            return r;
        };
    }

    /* open with the page; refresh what I may do whenever the team's data is loaded */
    const origSwitch = App.switchView.bind(App);
    App.switchView = function (view) {
        const r = origSwitch.apply(App, arguments);
        if (view === 'role-settings') render();
        return r;
    };
    const origLoad = App._loadData.bind(App);
    App._loadData = async function () {
        const r = await origLoad.apply(App, arguments);
        await loadAccess();
        /* other pages read the department names from the แผนก box: keep it the real list */
        if (live()) { try { R.data = await rpc('cw_rbac_overview', { p_company: team() }); paintDepartments(); } catch (e) { } }
        if (App.applyGlobalPermissions) try { App.applyGlobalPermissions(); } catch (e) { }
        /* the accounting page may have opened before the rights arrived */
        const acc = document.getElementById('view-accounting');
        if (acc && !acc.classList.contains('hidden') && typeof Accounting !== 'undefined' && Accounting.init) try { Accounting.init(); } catch (e) { }
        return r;
    };
    /* switching Thai/English redraws this page in the new language */
    if (App.changeLanguage) {
        const origLang = App.changeLanguage.bind(App);
        App.changeLanguage = function () {
            const r = origLang.apply(App, arguments);
            if (R.data) { try { paintRoles(); paintDepartments(); paint(); } catch (e) { } }
            return r;
        };
    }
    window.CwRbac = { render, loadAccess };
})();
