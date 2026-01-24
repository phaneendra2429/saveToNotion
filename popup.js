
document.addEventListener('DOMContentLoaded', async () => {
    // --- DOM Elements ---
    const views = {
        settings: document.getElementById('global-settings-view'),
        dashboard: document.getElementById('dashboard-view'),
        addDb: document.getElementById('add-db-view'),
        config: document.getElementById('config-view'),
        save: document.getElementById('save-view')
    };

    const headerTitle = document.getElementById('header-title');

    // Buttons
    const btns = {
        home: document.getElementById('btn-home'),
        globalSettings: document.getElementById('btn-global-settings'),
        saveGlobal: document.getElementById('btn-save-global'),
        cancelGlobal: document.getElementById('btn-cancel-global'),
        addDb: document.getElementById('btn-add-db'),
        validateDb: document.getElementById('btn-validate-db'),
        cancelAdd: document.getElementById('btn-cancel-add'),
        saveConfig: document.getElementById('btn-save-config'),
        savePage: document.getElementById('btn-save-page')
    };

    // Inputs & Lists
    const inputs = {
        token: document.getElementById('notion-token'),
        newDbId: document.getElementById('new-db-id'),
        newDbName: document.getElementById('new-db-name'),
        mapUrl: document.getElementById('map-url'),
        title: document.getElementById('page-title'),
        includeSelection: document.getElementById('include-selection')
    };

    const containers = {
        dbList: document.getElementById('db-list'),
        fieldList: document.getElementById('field-list'),
        properties: document.getElementById('properties-container'),
        // Statuses
        globalStatus: document.getElementById('global-status'),
        dashboardStatus: document.getElementById('dashboard-status'),
        addStatus: document.getElementById('add-status'),
        configStatus: document.getElementById('config-status'),
        saveStatus: document.getElementById('save-status'),
        configLoading: document.getElementById('config-loading'),
        configDbName: document.getElementById('config-db-name')
    };

    // --- State ---
    let state = {
        notionToken: '',
        databases: [] // { id, name, schema, config: { visibleIds, urlPropId, titlePropId } }
    };

    let tempDbState = null; // Used during "Add DB" flow
    let activeDbIndex = -1; // Used during "Save" flow

    // --- Initialization ---
    await init();

    // --- Event Listeners ---
    btns.home.addEventListener('click', () => showView('dashboard'));
    btns.globalSettings.addEventListener('click', () => showView('settings'));
    btns.addDb.addEventListener('click', () => {
        clearAddForm();
        showView('addDb');
    });

    // Global Settings
    btns.saveGlobal.addEventListener('click', handleSaveGlobal);
    btns.cancelGlobal.addEventListener('click', () => {
        if (state.notionToken) showView('dashboard');
    });

    // Add DB
    btns.validateDb.addEventListener('click', handleValidateDb);
    btns.cancelAdd.addEventListener('click', () => showView('dashboard'));

    // Config
    btns.saveConfig.addEventListener('click', handleSaveConfig);

    // Save Page
    btns.savePage.addEventListener('click', handleSavePage);


    // --- Logic ---

    async function init() {
        const data = await chrome.storage.sync.get(['notionToken', 'databaseId', 'config', 'schema', 'databases']);

        // Migration: If we have old single-DB data but no list yet
        if (data.databaseId && data.config && (!data.databases || data.databases.length === 0)) {
            const legacyDb = {
                id: data.databaseId,
                name: 'My Database', // Default name
                schema: data.schema,
                config: data.config
            };
            state.notionToken = data.notionToken;
            state.databases = [legacyDb];

            // Clean up old
            await chrome.storage.sync.remove(['databaseId', 'config', 'schema']);
            await chrome.storage.sync.set({ databases: state.databases });
        } else {
            state.notionToken = data.notionToken || '';
            state.databases = data.databases || [];
        }

        inputs.token.value = state.notionToken;

        if (!state.notionToken) {
            showView('settings');
        } else if (state.databases.length === 0) {
            // Token exists but no databases, encourage adding one
            showView('dashboard');
        } else {
            showView('dashboard');
        }
    }

    function showView(viewName) {
        // Hide all
        Object.values(views).forEach(el => el.classList.add('hidden'));

        // Show target
        views[viewName].classList.remove('hidden');

        // Navigation State
        if (viewName === 'settings' && !state.notionToken) {
            btns.home.classList.add('hidden'); // Cant go home if no token
            btns.cancelGlobal.classList.add('hidden');
        } else {
            btns.home.classList.remove('hidden');
            btns.cancelGlobal.classList.remove('hidden');
        }

        if (viewName === 'dashboard') {
            btns.home.classList.add('hidden'); // Already home
            renderDashboard();
        }

        if (viewName === 'addDb') {
            inputs.newDbId.focus();
        }
    }

    // --- Dashboard ---
    function renderDashboard() {
        headerTitle.textContent = "Save to Notion";
        containers.dbList.innerHTML = '';

        if (state.databases.length === 0) {
            containers.dbList.innerHTML = '<p class="subtext" style="text-align:center;">No databases connected yet.</p>';
            return;
        }

        state.databases.forEach((db, index) => {
            const div = document.createElement('div');
            div.className = 'db-item';
            div.onclick = (e) => {
                // Ignore clicks on actions
                if (e.target.closest('.db-item-actions')) return;
                openSaveForm(index);
            };

            const info = document.createElement('div');
            info.innerHTML = `<strong>${db.name || 'Untitled'}</strong><span>${maskId(db.id)}</span>`;

            const actions = document.createElement('div');
            actions.className = 'db-item-actions';

            const btnDel = document.createElement('button');
            btnDel.className = 'btn-delete-db';
            btnDel.textContent = '🗑️';
            btnDel.title = 'Remove Database';
            btnDel.onclick = async (e) => {
                e.stopPropagation();
                if (confirm(`Remove "${db.name}"?`)) {
                    state.databases.splice(index, 1);
                    await chrome.storage.sync.set({ databases: state.databases });
                    renderDashboard();
                }
            };

            actions.appendChild(btnDel);
            div.appendChild(info);
            div.appendChild(actions);
            containers.dbList.appendChild(div);
        });
    }

    // --- Global Settings ---
    async function handleSaveGlobal() {
        const t = inputs.token.value.trim();
        if (!t) {
            showStatus(containers.globalStatus, 'Token is required', 'error');
            return;
        }
        state.notionToken = t;
        await chrome.storage.sync.set({ notionToken: t });
        showView('dashboard');
    }

    // --- Add Database ---
    function clearAddForm() {
        inputs.newDbId.value = '';
        inputs.newDbName.value = '';
        showStatus(containers.addStatus, '');
    }

    async function handleValidateDb() {
        const id = inputs.newDbId.value.trim();
        const name = inputs.newDbName.value.trim();

        if (!id) {
            showStatus(containers.addStatus, 'Database ID is required', 'error');
            return;
        }

        btns.validateDb.disabled = true;
        btns.validateDb.textContent = 'Verifying...';
        showStatus(containers.addStatus, '');

        try {
            const schema = await fetchDatabaseSchema(state.notionToken, id);

            // Temporary state for config view
            tempDbState = {
                id: id,
                name: name || 'Notion Database',
                schema: schema
            };

            btns.validateDb.disabled = false;
            btns.validateDb.textContent = 'Next: Configure Fields';

            showConfigViewForNew();

        } catch (e) {
            btns.validateDb.disabled = false;
            btns.validateDb.textContent = 'Next: Configure Fields';
            showStatus(containers.addStatus, 'Error: Could not access database. Check Token/ID.', 'error');
        }
    }

    // --- Configuration ---
    function showConfigViewForNew() {
        showView('config');
        containers.configDbName.textContent = `Config: ${tempDbState.name}`;
        renderConfigList(tempDbState.schema);
    }

    function renderConfigList(properties) {
        containers.fieldList.innerHTML = '';
        inputs.mapUrl.innerHTML = '<option value="">(None)</option>';

        const sortedEntries = Object.entries(properties).sort((a, b) => {
            if (a[1].type === 'title') return -1;
            if (b[1].type === 'title') return 1;
            return 0;
        });

        sortedEntries.forEach(([name, prop]) => {
            const id = prop.id;
            const type = prop.type;

            if (['url', 'rich_text', 'title'].includes(type)) {
                const opt = document.createElement('option');
                opt.value = id;
                opt.textContent = name;
                if (type === 'url') opt.selected = true;
                inputs.mapUrl.appendChild(opt);
            }

            if (['created_by', 'last_edited_by', 'created_time', 'last_edited_time'].includes(type)) return;

            const div = document.createElement('div');
            div.className = 'field-item';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.value = id;
            checkbox.id = `chk-${id}`;
            checkbox.checked = true;

            const label = document.createElement('label');
            label.htmlFor = `chk-${id}`;
            label.style.display = 'flex';
            label.width = '100%';
            label.innerHTML = `<span>${name}</span><span class="type-badge">${type}</span>`;

            div.appendChild(checkbox);
            div.appendChild(label);
            containers.fieldList.appendChild(div);
        });

        containers.configLoading.style.display = 'none';
    }

    async function handleSaveConfig() {
        // Collect config
        const visibleIds = [];
        containers.fieldList.querySelectorAll('input[type="checkbox"]').forEach(cb => {
            if (cb.checked) visibleIds.push(cb.value);
        });

        const urlPropId = inputs.mapUrl.value;
        const titleEntry = Object.entries(tempDbState.schema).find(([_, p]) => p.type === 'title');
        const titlePropId = titleEntry ? titleEntry[1].id : null;

        const config = { visibleIds, urlPropId, titlePropId };

        // Finalize DB Object
        const newDb = {
            id: tempDbState.id,
            name: tempDbState.name,
            schema: tempDbState.schema, // Cache schema
            config: config
        };

        // Add to state
        state.databases.push(newDb);
        await chrome.storage.sync.set({ databases: state.databases });

        tempDbState = null;
        showView('dashboard');
    }

    // --- Save Page ---
    function openSaveForm(index) {
        activeDbIndex = index;
        const db = state.databases[index];
        headerTitle.textContent = `Save to ${db.name}`;

        showView('save');
        renderSaveForm(db);
    }

    function renderSaveForm(db) {
        containers.properties.innerHTML = '';

        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs[0]) inputs.title.value = tabs[0].title;
        });

        Object.entries(db.schema).forEach(([name, prop]) => {
            if (!db.config.visibleIds.includes(prop.id)) return;
            if (prop.id === db.config.titlePropId) return;

            const div = document.createElement('div');
            div.className = 'form-group';
            div.innerHTML = `<label>${name}</label>`;

            let input;
            const inputId = `input-${prop.id}`;

            if (prop.type === 'select' || prop.type === 'multi_select') {
                input = document.createElement('select');
                input.id = inputId;
                input.innerHTML = `<option value="">Select...</option>`;
                (prop.select || prop.multi_select).options.forEach(o => {
                    input.add(new Option(o.name, o.name));
                });
            } else if (prop.type === 'checkbox') {
                input = document.createElement('input');
                input.type = 'checkbox';
                input.id = inputId;
            } else {
                input = document.createElement('input');
                input.type = 'text';
                input.id = inputId;

                // Auto-fill URL mapping
                if (prop.id === db.config.urlPropId) {
                    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                        if (tabs[0]) input.value = tabs[0].url;
                    });
                }
            }

            div.appendChild(input);
            containers.properties.appendChild(div);
        });
    }

    async function handleSavePage() {
        if (activeDbIndex === -1) return;
        const db = state.databases[activeDbIndex];

        btns.savePage.disabled = true;
        btns.savePage.textContent = 'Saving...';
        showStatus(containers.saveStatus, '');

        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

            const properties = {};

            // Title
            if (db.config.titlePropId) {
                properties[db.config.titlePropId] = {
                    title: [{ text: { content: inputs.title.value } }]
                };
            }

            // Custom Fields
            Object.values(db.schema).forEach(prop => {
                if (!db.config.visibleIds.includes(prop.id)) return;
                if (prop.id === db.config.titlePropId) return;

                const el = document.getElementById(`input-${prop.id}`);
                if (!el) return;
                const val = (el.type === 'checkbox') ? el.checked : el.value;
                if (!val && val !== false) return;

                if (prop.type === 'select') properties[prop.id] = { select: { name: val } };
                else if (prop.type === 'multi_select') properties[prop.id] = { multi_select: [{ name: val }] };
                else if (prop.type === 'checkbox') properties[prop.id] = { checkbox: val };
                else if (prop.type === 'url') properties[prop.id] = { url: val };
                else if (prop.type === 'rich_text') properties[prop.id] = { rich_text: [{ text: { content: val } }] };
            });

            // Content
            let children = [];
            if (inputs.includeSelection.checked) {
                const sel = await getSelectionFromTab(tab.id);
                if (sel) {
                    children.push({
                        object: 'block',
                        type: 'paragraph',
                        paragraph: { rich_text: [{ type: 'text', text: { content: sel } }] }
                    });
                }
            }
            // Add URL block if not mapped? Optional.

            await saveToNotionAPI(state.notionToken, {
                parent: { database_id: db.id },
                icon: tab.favIconUrl ? { type: 'external', external: { url: tab.favIconUrl } } : undefined,
                properties,
                children: children.length ? children : undefined
            });

            showStatus(containers.saveStatus, 'Saved!', 'success');
            setTimeout(() => window.close(), 1500);

        } catch (e) {
            console.error(e);
            showStatus(containers.saveStatus, `Error: ${e.message}`, 'error');
            btns.savePage.disabled = false;
            btns.savePage.textContent = 'Save to Notion';
        }
    }

    // --- Helpers ---
    async function fetchDatabaseSchema(token, dbId) {
        const res = await fetch(`https://api.notion.com/v1/databases/${dbId}`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${token}`, 'Notion-Version': '2022-06-28' }
        });
        if (!res.ok) throw new Error(`API Error ${res.status}`);
        const data = await res.json();
        return data.properties;
    }

    async function saveToNotionAPI(token, body) {
        const res = await fetch('https://api.notion.com/v1/pages', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.message || 'Save failed');
        }
        return res.json();
    }

    async function getSelectionFromTab(tabId) {
        const res = await chrome.scripting.executeScript({
            target: { tabId },
            func: () => window.getSelection().toString()
        });
        return res[0]?.result || '';
    }

    function showStatus(el, msg, type = 'info') {
        el.textContent = msg;
        el.className = 'status ' + type;
    }

    function maskId(id) {
        if (!id || id.length < 8) return id;
        return id.substring(0, 4) + '...' + id.substring(id.length - 4);
    }
});
