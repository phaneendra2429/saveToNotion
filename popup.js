
document.addEventListener('DOMContentLoaded', async () => {
    // Detect Sidebar Mode
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('mode') === 'sidebar') {
        document.body.classList.add('sidebar-mode');
    }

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
        openSidePanel: document.getElementById('btn-open-sidepanel'),
        globalSettings: document.getElementById('btn-global-settings'),
        saveGlobal: document.getElementById('btn-save-global'),
        cancelGlobal: document.getElementById('btn-cancel-global'),
        addDb: document.getElementById('btn-add-db'),
        validateDb: document.getElementById('btn-validate-db'),
        cancelAdd: document.getElementById('btn-cancel-add'),
        saveConfig: document.getElementById('btn-save-config'),
        saveConfig: document.getElementById('btn-save-config'),
        savePage: document.getElementById('btn-save-page'),
        refreshPage: document.getElementById('btn-refresh-page')
    };

    // Inputs & Lists
    const inputs = {
        token: document.getElementById('notion-token'),
        newDbId: document.getElementById('new-db-id'),
        newDbName: document.getElementById('new-db-name'),
        mapUrl: document.getElementById('map-url'),
        title: document.getElementById('page-title'),
        includeSelection: document.getElementById('include-selection'),
        configIconSelector: document.getElementById('config-icon-selector'),
        configIconSelector: document.getElementById('config-icon-selector'),
        manualContent: document.getElementById('manual-content'),
        manualIcon: document.getElementById('manual-icon'),
        iconPreview: document.getElementById('icon-preview')
    };

    const containers = {
        dbList: document.getElementById('db-list'),
        fieldList: document.getElementById('field-list'),
        properties: document.getElementById('properties-container'),
        status: {
            global: document.getElementById('global-status'),
            dash: document.getElementById('dashboard-status'),
            add: document.getElementById('add-status'),
            config: document.getElementById('config-status'),
            save: document.getElementById('save-status')
        },
        configLoading: document.getElementById('config-loading'),
        configDbName: document.getElementById('config-db-name')
    };

    // --- State ---
    let state = {
        notionToken: '',
        databases: [] // { id, name, schema, config: { visibleIds, urlPropId, titlePropId, selectors: {}, iconSelector: '' } }
    };

    let tempDbState = null;
    let activeDbIndex = -1;
    let isEditingConfig = false;

    // --- Initialization ---
    await init();

    // --- Event Listeners ---
    if (btns.openSidePanel) {
        btns.openSidePanel.addEventListener('click', async () => {
            const windowObj = await chrome.windows.getCurrent();
            // Open side panel for the current window
            await chrome.sidePanel.open({ windowId: windowObj.id });
            window.close();
        });
    }

    btns.home.addEventListener('click', () => showView('dashboard'));
    btns.globalSettings.addEventListener('click', () => showView('settings'));
    btns.addDb.addEventListener('click', () => { clearAddForm(); showView('addDb'); });

    btns.saveGlobal.addEventListener('click', handleSaveGlobal);
    btns.cancelGlobal.addEventListener('click', () => { if (state.notionToken) showView('dashboard'); });

    btns.validateDb.addEventListener('click', handleValidateDb);
    btns.cancelAdd.addEventListener('click', () => showView('dashboard'));

    btns.saveConfig.addEventListener('click', handleSaveConfig);
    btns.saveConfig.addEventListener('click', handleSaveConfig);
    btns.saveConfig.addEventListener('click', handleSaveConfig);
    btns.savePage.addEventListener('click', handleSavePage);
    btns.refreshPage.addEventListener('click', () => {
        if (activeDbIndex !== -1) openSaveForm(activeDbIndex);
    });

    // Icon Preview Listener
    inputs.manualIcon.addEventListener('input', () => {
        const url = inputs.manualIcon.value.trim();
        if (url) {
            inputs.iconPreview.src = url;
            inputs.iconPreview.style.display = 'block';
        } else {
            inputs.iconPreview.style.display = 'none';
        }
    });

    // --- Logic ---

    async function init() {
        // Switch to local storage for larger capacity (schemas can be big)
        const data = await chrome.storage.local.get(['notionToken', 'databases']);
        state.notionToken = data.notionToken || '';
        state.databases = data.databases || [];
        inputs.token.value = state.notionToken;

        if (!state.notionToken) showView('settings');
        else showView('dashboard');
    }

    function showView(viewName) {
        Object.values(views).forEach(el => el.classList.add('hidden'));
        views[viewName].classList.remove('hidden');

        // Close any open custom dropdowns
        document.querySelectorAll('.select-dropdown.open').forEach(el => el.classList.remove('open'));

        if (viewName === 'settings' && !state.notionToken) {
            btns.home.classList.add('hidden');
            btns.cancelGlobal.classList.add('hidden');
        } else {
            btns.home.classList.remove('hidden');
            btns.cancelGlobal.classList.remove('hidden');
        }

        if (viewName === 'dashboard') {
            btns.home.classList.add('hidden');
            renderDashboard();
        }

        if (viewName === 'save') {
            btns.refreshPage.classList.remove('hidden');
        } else {
            btns.refreshPage.classList.add('hidden');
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
                if (e.target.closest('.db-item-actions')) return;
                openSaveForm(index);
            };

            const info = document.createElement('div');
            info.innerHTML = `<strong>${db.name || 'Untitled'}</strong><span>${maskId(db.id)}</span>`;

            const actions = document.createElement('div');
            actions.className = 'db-item-actions';

            const btnConfig = document.createElement('button');
            btnConfig.textContent = '⚙️';
            btnConfig.title = 'Configure Fields';
            btnConfig.style.fontSize = '12px';
            btnConfig.onclick = (e) => {
                e.stopPropagation();
                openConfigForExisting(index);
            };

            const btnDel = document.createElement('button');
            btnDel.className = 'btn-delete-db';
            btnDel.textContent = '🗑️';
            btnDel.onclick = async (e) => {
                e.stopPropagation();
                if (confirm(`Remove "${db.name}"?`)) {
                    state.databases.splice(index, 1);
                    await chrome.storage.local.set({ databases: state.databases });
                    renderDashboard();
                }
            };

            actions.appendChild(btnConfig);
            actions.appendChild(btnDel);
            div.appendChild(info);
            div.appendChild(actions);
            containers.dbList.appendChild(div);
        });
    }

    // --- Global Settings ---
    async function handleSaveGlobal() {
        const t = inputs.token.value.trim();
        if (!t) return;
        state.notionToken = t;
        await chrome.storage.local.set({ notionToken: t });
        showView('dashboard');
    }

    // --- Add Database ---
    function clearAddForm() {
        inputs.newDbId.value = '';
        inputs.newDbName.value = '';
        containers.status.add.textContent = '';
    }

    async function handleValidateDb() {
        const id = inputs.newDbId.value.trim();
        const name = inputs.newDbName.value.trim();
        if (!id) return;

        btns.validateDb.disabled = true;
        try {
            const { properties, dataSourceId } = await fetchDatabaseSchema(state.notionToken, id);
            if (!properties || Object.keys(properties).length === 0) {
                throw new Error('No properties found. Check permissions or ID.');
            }
            tempDbState = { id, name: name || 'Notion Database', schema: properties, dataSourceId };
            isEditingConfig = false;
            btns.validateDb.disabled = false;
            showConfigView(tempDbState.schema, true);
        } catch (e) {
            btns.validateDb.disabled = false;
            containers.status.add.textContent = `Error: ${e.message}`;
            containers.status.add.className = 'status error';
        }
    }

    function openConfigForExisting(index) {
        tempDbState = { ...state.databases[index] };
        activeDbIndex = index;
        isEditingConfig = true;
        showConfigView(tempDbState.schema, false);
    }

    // --- Configuration ---
    function showConfigView(properties, isNew) {
        showView('config');
        containers.configDbName.textContent = `Config: ${tempDbState.name}`;

        // Icon Selector
        inputs.configIconSelector.value = (!isNew && tempDbState.config?.iconSelector) ? tempDbState.config.iconSelector : '';

        renderConfigList(properties, isNew ? null : tempDbState.config);
    }

    function renderConfigList(properties, existingConfig) {
        containers.fieldList.innerHTML = '';
        inputs.mapUrl.innerHTML = '<option value="">(None)</option>';

        const sortedEntries = Object.entries(properties).sort((a, b) => {
            if (a[1].type === 'title') return -1;
            if (b[1].type === 'title') return 1;
            return 0;
        });

        // Reordering Logic: Sort by existingConfig.visibleIds order if present
        if (existingConfig && existingConfig.visibleIds) {
            const orderMap = new Map();
            existingConfig.visibleIds.forEach((id, index) => orderMap.set(id, index));
            // Items not in visibleIds (new props) go to end
            const maxOrder = existingConfig.visibleIds.length;

            sortedEntries.sort((a, b) => {
                const idA = a[1].id;
                const idB = b[1].id;
                const orderA = orderMap.has(idA) ? orderMap.get(idA) : maxOrder + 1;
                const orderB = orderMap.has(idB) ? orderMap.get(idB) : maxOrder + 1;
                return orderA - orderB;
            });
        }

        const visibleSet = new Set(existingConfig?.visibleIds || []);
        const selectorMap = existingConfig?.selectors || {};

        sortedEntries.forEach(([name, prop]) => {
            const id = prop.id;
            const type = prop.type;

            if (['url', 'rich_text', 'title'].includes(type)) {
                const opt = document.createElement('option');
                opt.value = id;
                opt.textContent = name;
                if (existingConfig?.urlPropId === id) opt.selected = true;
                else if (!existingConfig && type === 'url') opt.selected = true;
                inputs.mapUrl.appendChild(opt);
            }

            if (['created_by', 'last_edited_by', 'created_time', 'last_edited_time'].includes(type)) return;

            const div = document.createElement('div');
            div.className = 'field-item';
            div.draggable = true; // Enable Drag properties
            div.dataset.propId = id; // Store ID for reordering

            // Drag Events
            div.addEventListener('dragstart', () => div.classList.add('dragging'));
            div.addEventListener('dragend', () => div.classList.remove('dragging'));

            const header = document.createElement('div');
            header.className = 'field-item-header';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.value = id;
            checkbox.id = `chk-${id}`;
            checkbox.checked = existingConfig ? visibleSet.has(id) : true;

            checkbox.onchange = () => {
                const selContainer = div.querySelector('.selector-input-container');
                if (selContainer) {
                    if (checkbox.checked) selContainer.classList.add('visible');
                    else selContainer.classList.remove('visible');
                }
            };

            const label = document.createElement('label');
            label.htmlFor = `chk-${id}`;
            label.innerHTML = `<span>${name}</span><span class="type-badge">${type}</span>`;

            header.appendChild(checkbox);
            header.appendChild(label);
            div.appendChild(header);

            // Selector Input support: Text, Title, URL, Number, Email, Phone, Relation (maybe?)
            // Supporting selectors for most fields makes sense if we extract text
            if (true) { // All visible fields get a selector option per request
                const selContainer = document.createElement('div');
                selContainer.className = 'selector-input-container';
                if (checkbox.checked) selContainer.classList.add('visible');

                const selInput = document.createElement('input');
                selInput.type = 'text';
                selInput.className = 'selector-input';
                selInput.placeholder = 'CSS Selector (Optional)';
                selInput.dataset.propId = id;
                selInput.value = selectorMap[id] || '';

                selContainer.appendChild(selInput);
                div.appendChild(selContainer);
            }

            containers.fieldList.appendChild(div);
        });

        // Add Drag Over Event to Container
        containers.fieldList.addEventListener('dragover', (e) => {
            e.preventDefault();
            const afterElement = getDragAfterElement(containers.fieldList, e.clientY);
            const draggable = document.querySelector('.dragging');
            if (afterElement == null) {
                containers.fieldList.appendChild(draggable);
            } else {
                containers.fieldList.insertBefore(draggable, afterElement);
            }
        });

        containers.configLoading.style.display = 'none';
    }

    async function handleSaveConfig() {
        const visibleIds = [];
        const selectors = {};

        // Order is determined by DOM order now
        containers.fieldList.querySelectorAll('.field-item').forEach(item => {
            const cb = item.querySelector('input[type="checkbox"]');
            if (cb && cb.checked) {
                visibleIds.push(cb.value);
                const selInput = item.querySelector('.selector-input');
                if (selInput && selInput.value.trim()) {
                    selectors[cb.value] = selInput.value.trim();
                }
            }
        });

        const urlPropId = inputs.mapUrl.value;
        const iconSelector = inputs.configIconSelector.value.trim();
        const titleEntry = Object.entries(tempDbState.schema).find(([_, p]) => p.type === 'title');
        const titlePropId = titleEntry ? titleEntry[1].id : null;

        const config = { visibleIds, urlPropId, titlePropId, selectors, iconSelector };

        const newDb = {
            id: tempDbState.id,
            name: tempDbState.name,
            schema: tempDbState.schema,
            dataSourceId: tempDbState.dataSourceId, // Persist dataSourceId
            config: config
        };

        if (isEditingConfig) {
            state.databases[activeDbIndex] = newDb;
        } else {
            state.databases.push(newDb);
        }

        try {
            await chrome.storage.local.set({ databases: state.databases });

            // UX: Show success and wait
            containers.status.config.textContent = 'Configuration Saved!';
            containers.status.config.className = 'status success';
            setTimeout(() => {
                containers.status.config.textContent = '';
                containers.status.config.className = 'status';
                tempDbState = null;
                showView('dashboard');
            }, 2000);

        } catch (e) {
            console.error("Storage error:", e);
            containers.status.config.textContent = 'Error saving: ' + e.message;
            containers.status.config.className = 'status error';
        }
    }

    // --- Save Page ---
    async function openSaveForm(index) {
        activeDbIndex = index;
        const db = state.databases[index];
        headerTitle.textContent = `Save: ${db.name}`;

        showView('save');
        showView('save');
        containers.properties.innerHTML = '<p class="loading-text">Loading...</p>';

        // Reset Button State
        btns.savePage.disabled = false;
        btns.savePage.textContent = 'Save to Notion';
        containers.status.save.textContent = '';
        containers.status.save.className = 'status';

        // Clear previous values explicitly
        inputs.title.value = '';
        inputs.manualContent.value = '';
        inputs.manualIcon.value = '';
        inputs.iconPreview.style.display = 'none';

        try {
            const selectors = { ...db.config.selectors };
            // Special key for icon
            if (db.config.iconSelector) selectors['__icon__'] = db.config.iconSelector;

            const rawScraped = await runScraper(selectors);

            if (rawScraped['__icon__']) {
                scrapedIcon = rawScraped['__icon__'];
                delete rawScraped['__icon__'];
            }
            scrapedData = rawScraped;
        } catch (e) { console.error("Scraper error", e); }

        renderSaveForm(db, scrapedData);

        // 2. Fetch Relations if needed
        await populateRelations(db);

        // 3. Store Scraped Icon for save step
        state.currentScrapedIcon = scrapedIcon;

        // Reset Manual Inputs
        inputs.manualContent.value = '';
        if (scrapedIcon) {
            inputs.manualIcon.value = scrapedIcon;
            inputs.iconPreview.src = scrapedIcon;
            inputs.iconPreview.style.display = 'block';
        } else {
            inputs.manualIcon.value = '';
            inputs.iconPreview.src = '';
            inputs.iconPreview.style.display = 'none';
        }
    }

    function renderSaveForm(db, scrapedData) {
        containers.properties.innerHTML = '';

        // Title Logic: Scraped (if selector existed & found) > Tab Title
        // Note: db.config.selectors[titlePropId] check ensures we only prioritize if user INTENDED to scrape title
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            const tab = tabs[0];
            const titleId = db.config.titlePropId;
            const hasTitleSelector = db.config.selectors?.[titleId];

            if (hasTitleSelector && scrapedData[titleId]) {
                inputs.title.value = scrapedData[titleId];
            } else {
                inputs.title.value = tab ? tab.title : '';
            }
        });

        // Render in order of config.visibleIds
        // Create ID lookup map since db.schema is Name-keyed
        const idToPropMap = new Map();
        Object.entries(db.schema).forEach(([name, prop]) => {
            idToPropMap.set(prop.id, { name, prop });
        });

        // Render in order of config.visibleIds
        const orderedProps = [];
        if (db.config.visibleIds) {
            db.config.visibleIds.forEach(id => {
                if (idToPropMap.has(id)) {
                    const { name, prop } = idToPropMap.get(id);
                    orderedProps.push([name, prop]);
                }
            });
        }
        // Fallback for any props not in visibleIds (shouldn't happen for visible ones) or if no config
        // Actually, we ONLY render what is in visibleIds.

        orderedProps.forEach(([name, prop]) => {
            if (!db.config.visibleIds.includes(prop.id)) return;
            if (prop.id === db.config.titlePropId) return;

            const div = document.createElement('div');
            div.className = 'form-group';
            div.innerHTML = `<label>${name}</label>`;

            let input;
            const inputId = `input-${prop.id}`;
            const scrapedVal = scrapedData[prop.id] || '';

            if (prop.type === 'select' || prop.type === 'multi_select') {
                const isMulti = prop.type === 'multi_select';
                const options = (prop.select || prop.multi_select).options.map(o => ({
                    label: o.name,
                    value: o.name,
                    color: o.color
                }));
                // Create container for custom select
                const container = document.createElement('div');
                div.appendChild(container);

                // Initial value
                let initial = scrapedVal;
                // If multi-select, try to handle if scrapedVal is single string or array? 
                // Scraper currently returns single string usually. 
                // If creating completely new custom select, we handle initial validation in helper.

                createCustomSelect({
                    container: container,
                    inputId: inputId,
                    options: options,
                    isMulti: isMulti,
                    allowCreate: true, // Allow creating new tags
                    initialValue: initial
                });
            } else if (prop.type === 'relation') {
                // Placeholder for relation, will be populated later
                const container = document.createElement('div');
                container.id = `container-${inputId}`; // Helper ID to find it later
                container.dataset.relationDb = prop.relation.database_id;
                container.innerHTML = `<div class="select-trigger" style="color:#777">Loading items...</div>`;
                div.appendChild(container);
            } else if (prop.type === 'checkbox') {
                input = document.createElement('input');
                input.type = 'checkbox';
                input.id = inputId;
            } else if (prop.type === 'date') {
                const dateContainer = document.createElement('div');
                dateContainer.style.display = 'flex';
                dateContainer.style.gap = '8px';

                const dateInput = document.createElement('input');
                dateInput.type = 'datetime-local';
                dateInput.id = inputId;
                dateInput.style.flex = '1';

                const btnToday = document.createElement('button');
                btnToday.textContent = 'Today';
                btnToday.type = 'button'; // Prevent form submission
                btnToday.className = 'secondary-btn';
                btnToday.style.marginTop = '0'; // Override generic margin
                btnToday.style.width = 'auto';
                btnToday.style.padding = '6px 10px';
                btnToday.onclick = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const now = new Date();
                    // Local time adjustment manually to match YYYY-MM-DDTHH:mm
                    const offset = now.getTimezoneOffset() * 60000;
                    const localIso = new Date(now.getTime() - offset).toISOString().slice(0, 16);
                    dateInput.value = localIso;
                };

                dateContainer.appendChild(dateInput);
                dateContainer.appendChild(btnToday);
                div.appendChild(dateContainer);

                // Do not assign to 'input' so the outer code doesn't append it again
                input = null;
            } else {
                input = document.createElement('input');
                input.type = 'text';
                input.id = inputId;
                input.value = scrapedVal; // Auto-fill scraped

                // Fallback: URL mapping if no scraped value
                if (!input.value && prop.id === db.config.urlPropId) {
                    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                        if (tabs[0]) input.value = tabs[0].url;
                    });
                }
            }

            if (input) div.appendChild(input);
            containers.properties.appendChild(div);
        });
    }

    async function populateRelations(db) {
        // Find all relation containers we created
        const relContainers = containers.properties.querySelectorAll('div[data-relation-db]');
        if (relContainers.length === 0) return;

        for (const container of relContainers) {
            const relDbId = container.dataset.relationDb;
            // The inputId was derived; we can reconstruct or look inside.
            // In renderSaveForm we didn't set ID on container but on children.
            // But we need the ID for the hidden input. 
            // The container.id is `container-input-{prop.id}`.
            const inputId = container.id.replace('container-', '');

            try {
                // Resolve relation DB ID to Data Source ID
                const pages = await fetchDatabasePages(state.notionToken, relDbId);

                const options = pages.map(p => {
                    const titleProp = Object.values(p.properties).find(p => p.type === 'title');
                    const title = titleProp?.title[0]?.plain_text || 'Untitled';
                    return {
                        label: title,
                        value: p.id,
                        icon: p.icon // Pass icon object
                    };
                });

                container.innerHTML = ''; // Clear "Loading..."
                createCustomSelect({
                    container: container,
                    inputId: inputId,
                    options: options,
                    isMulti: false, // Relations are usually single page unless mapped otherwise? 
                    // Actually relations can be multi. But let's stick to single to map safely for now or check config?
                    // Standard relation property can be has_more/etc. 
                    // Code allows `[{id: val}]` which is single. Let's keep single for simplicity unless requested.
                    allowCreate: false,
                    initialValue: ''
                });

            } catch (e) {
                container.innerHTML = `<div style="color:red; font-size:11px;">Error loading items</div>`;
                console.error(e);
            }
        }
    }

    async function handleSavePage() {
        if (activeDbIndex === -1) return;
        const db = state.databases[activeDbIndex];

        btns.savePage.disabled = true;
        btns.savePage.textContent = 'Saving...';
        containers.status.save.textContent = '';
        containers.status.save.className = 'status';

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

                let val;
                if (el.type === 'checkbox') {
                    val = el.checked;
                } else if (el.dataset.isCustomJson) {
                    // Custom Multi-Select returns JSON array
                    try {
                        val = JSON.parse(el.value);
                    } catch (e) { val = []; }
                } else {
                    val = el.value;
                }

                // Skip if empty (different checks for strict types)
                if (val === '' || val === null || (Array.isArray(val) && val.length === 0)) return;
                // Exception: Checkbox false is valid? Usually Notion checkbox false is default so maybe skip?
                if (prop.type === 'checkbox' && val === false) return;

                if (prop.type === 'select') {
                    // Select allows single string
                    properties[prop.id] = { select: { name: val } };
                }
                else if (prop.type === 'multi_select') {
                    // Multi Select expects objects
                    // Ensure val is array
                    const vals = Array.isArray(val) ? val : [val];
                    properties[prop.id] = { multi_select: vals.map(v => ({ name: v })) };
                }
                else if (prop.type === 'relation') {
                    // Relation expects array of IDs
                    // Our custom select might return single ID string for now
                    const vals = Array.isArray(val) ? val : [val];
                    properties[prop.id] = { relation: vals.map(id => ({ id: id })) };
                }
                else if (prop.type === 'checkbox') properties[prop.id] = { checkbox: val };
                else if (prop.type === 'date') {
                    // Notion expects ISO 8601 with timezone, e.g. "2020-08-12T02:12:33.231Z"
                    // datetime-local gives "2020-08-12T02:12". We can just format this.
                    if (val) {
                        properties[prop.id] = { date: { start: new Date(val).toISOString() } };
                    }
                }
                else if (prop.type === 'url') properties[prop.id] = { url: val };
                else if (prop.type === 'rich_text') properties[prop.id] = { rich_text: [{ text: { content: val } }] };
            });

            const children = [];

            // Helper to chunk text
            const createParagraphBlocks = (text) => {
                if (!text) return [];
                const blocks = [];
                const MAX_LEN = 2000;

                for (let i = 0; i < text.length; i += MAX_LEN) {
                    const chunk = text.substring(i, i + MAX_LEN);
                    blocks.push({
                        object: 'block',
                        type: 'paragraph',
                        paragraph: { rich_text: [{ type: 'text', text: { content: chunk } }] }
                    });
                }
                return blocks;
            };

            if (inputs.includeSelection.checked) {
                const sel = await getSelectionFromTab(tab.id);
                if (sel) children.push(...createParagraphBlocks(sel));
            }

            // Manual Content
            const manualText = inputs.manualContent.value.trim();
            if (manualText) {
                children.push(...createParagraphBlocks(manualText));
            }

            // Icon Strategy: Manual URL > Scraped > Tab Favicon
            let iconPayload = undefined;
            const manualIconUrl = inputs.manualIcon.value.trim();

            if (manualIconUrl) {
                iconPayload = { type: 'external', external: { url: manualIconUrl } };
            } else if (state.currentScrapedIcon) {
                iconPayload = { type: 'external', external: { url: state.currentScrapedIcon } };
            } else if (tab.favIconUrl) {
                iconPayload = { type: 'external', external: { url: tab.favIconUrl } };
            }

            // Lazy Migration: Ensure we have dataSourceId
            if (!db.dataSourceId) {
                console.log("Migrating to data_source_id...");
                db.dataSourceId = await getDataSourceId(state.notionToken, db.id);
                // Save updated DB config
                state.databases[activeDbIndex] = db;
                await chrome.storage.local.set({ databases: state.databases });
            }

            await saveToNotionAPI(state.notionToken, {
                parent: { data_source_id: db.dataSourceId },
                icon: iconPayload,
                properties,
                children: children.length ? children : undefined
            });

            containers.status.save.textContent = 'Saved!';
            containers.status.save.className = 'status success';
            containers.status.save.textContent = 'Saved!';
            containers.status.save.className = 'status success';
            setTimeout(() => {
                // Return to dashboard instead of closing
                showView('dashboard');
                // Optional: Clear form or reset logic if needed, but showView handles hiding
            }, 1000);

        } catch (e) {
            console.error(e);
            containers.status.save.textContent = `Error: ${e.message}`;
            containers.status.save.className = 'status error';
            btns.savePage.disabled = false;
            btns.savePage.textContent = 'Save to Notion';
        }
    }

    // --- Helpers ---
    async function runScraper(selectors) {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: (selectorMap) => {
                const data = {};
                for (const [key, sel] of Object.entries(selectorMap)) {
                    if (!sel) continue;
                    try {
                        const el = document.querySelector(sel);
                        if (el) {
                            if (key === '__icon__' && el.tagName === 'IMG') {
                                data[key] = el.src;
                            } else if (key === '__icon__') {
                                // Fallback if user selected non-img for icon? src or href?
                                data[key] = el.getAttribute('src') || el.getAttribute('href');
                            } else {
                                data[key] = el.innerText.trim();
                            }
                        }
                    } catch (e) { }
                }
                return data;
            },
            args: [selectors]
        });
        return results[0]?.result || {};
    }

    async function getDataSourceId(token, dbId) {
        const res = await fetch(`https://api.notion.com/v1/databases/${dbId}`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${token}`, 'Notion-Version': '2025-09-03' }
        });
        if (!res.ok) throw new Error(`API Error ${res.status}`);
        const data = await res.json();
        if (data.data_sources && data.data_sources.length > 0) {
            return data.data_sources[0].id;
        }
        throw new Error('No Data Source ID found for this Database');
    }

    async function fetchDatabaseSchema(token, id) {
        let targetDataSourceId = id; // Default to assuming input is DS ID if DB fetch fails

        // Strategy 1: Try as Database ID (standard)
        try {
            const res = await fetch(`https://api.notion.com/v1/databases/${id}`, {
                method: 'GET',
                headers: { 'Authorization': `Bearer ${token}`, 'Notion-Version': '2025-09-03' }
            });

            if (res.ok) {
                const data = await res.json();
                const dsId = data.data_sources?.[0]?.id;

                // If properties exist, we are good
                if (data.properties && Object.keys(data.properties).length > 0) {
                    return {
                        properties: data.properties,
                        dataSourceId: dsId || id
                    };
                }

                // If no properties (maybe restricted view?), but we found a Data Source ID,
                // we should try fetching that Data Source directly.
                if (dsId) {
                    console.log(`Database fetch ok but no properties. Found DS ID: ${dsId}. Switching to DS endpoint.`);
                    targetDataSourceId = dsId;
                }
            } else {
                console.log(`Database fetch failed (${res.status}), trying as Data Source ID...`);
            }
        } catch (e) {
            console.warn("Database fetch error:", e);
        }

        // Strategy 2: Fetch Data Source (using either input ID or discovered ID)
        console.log(`Fetching properties from Data Source: ${targetDataSourceId}`);
        const res = await fetch(`https://api.notion.com/v1/data_sources/${targetDataSourceId}`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${token}`, 'Notion-Version': '2025-09-03' }
        });

        if (!res.ok) {
            const err = await res.json().catch(() => ({ message: res.statusText }));
            throw new Error(`API (${res.status}): ${err.message || 'Unknown error'}`);
        }

        const data = await res.json();
        if (!data.properties || Object.keys(data.properties).length === 0) {
            console.warn("Data Source response has no properties:", data);
            throw new Error('Retrieved Data Source has no properties. Ensure the integration has access.');
        }

        return { properties: data.properties, dataSourceId: targetDataSourceId };
    }

    // New: Fetch pages for relations
    async function fetchDatabasePages(token, dbIdOrDataSourceId) {
        // We might be passed a dbId (from relation config) or a dataSourceId.
        // Try to assume it's a dataSourceId if it looks like one? 
        // Actually, for relations, we have the relation's database_id.
        // We need to resolve it.
        // Best effort: try to fetch as data source query? No, standard is to resolve first.

        let dsId = dbIdOrDataSourceId;
        // Simple heuristic: newer IDs might look different?
        // Safest is to just call getDataSourceId. If it fails (maybe it IS a datasource id?), we catch.
        // However, to avoid double fetching, we can try to rely on context.
        // But here we only have the ID.
        // Let's resolve it.
        try {
            dsId = await getDataSourceId(token, dbIdOrDataSourceId);
        } catch (e) {
            // If it failed, maybe it WAS a data source ID? or just invalid.
            // Let's proceed with original ID if resolution failed, hoping it might work or let error bubble from query.
            console.warn("Could not resolve as DB ID, trying as Data Source ID or proceeding", e);
        }

        const res = await fetch(`https://api.notion.com/v1/data_sources/${dsId}/query`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Notion-Version': '2025-09-03',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                page_size: 100,
                sorts: [{ timestamp: 'last_edited_time', direction: 'descending' }]
            })
        });
        if (!res.ok) throw new Error(`API Error ${res.status}`);
        const data = await res.json();
        return data.results;
    }

    async function saveToNotionAPI(token, body) {
        const res = await fetch('https://api.notion.com/v1/pages', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}`, 'Notion-Version': '2025-09-03', 'Content-Type': 'application/json' },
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

    function maskId(id) {
        if (!id || id.length < 8) return id;
        return id.substring(0, 4) + '...' + id.substring(id.length - 4);
    }

    function getDragAfterElement(container, y) {
        const draggableElements = [...container.querySelectorAll('.field-item:not(.dragging)')];

        return draggableElements.reduce((closest, child) => {
            const box = child.getBoundingClientRect();
            const offset = y - box.top - box.height / 2;
            if (offset < 0 && offset > closest.offset) {
                return { offset: offset, element: child };
            } else {
                return closest;
            }
        }, { offset: Number.NEGATIVE_INFINITY }).element;
    }

    // --- Custom Select Component ---
    function createCustomSelect({ container, inputId, options, isMulti, allowCreate, initialValue }) {
        // State
        let selectedValues = [];
        if (initialValue) {
            if (Array.isArray(initialValue)) selectedValues = initialValue;
            else selectedValues = [initialValue];
        } else {
            selectedValues = [];
        }

        // DOM Structure
        // <div class="custom-select-container">
        //    <input type="hidden" id="inputId" ...>
        //    <div class="select-trigger"></div>
        //    <div class="select-dropdown">
        //       <input class="select-search">
        //       <div class="options-list"></div>
        //    </div>
        // </div>

        const wrapper = document.createElement('div');
        wrapper.className = 'custom-select-container';

        const hiddenInput = document.createElement('input');
        hiddenInput.type = 'hidden';
        hiddenInput.id = inputId;
        if (isMulti) hiddenInput.dataset.isCustomJson = 'true';
        wrapper.appendChild(hiddenInput);

        const trigger = document.createElement('div');
        trigger.className = 'select-trigger';
        wrapper.appendChild(trigger);

        const dropdown = document.createElement('div');
        dropdown.className = 'select-dropdown';

        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.className = 'select-search';
        searchInput.placeholder = allowCreate ? "Search or create..." : "Search...";
        dropdown.appendChild(searchInput);

        const optionsList = document.createElement('div');
        optionsList.className = 'options-list';
        dropdown.appendChild(optionsList);

        wrapper.appendChild(dropdown);
        container.appendChild(wrapper);

        // Helper: Render Trigger
        const renderTrigger = () => {
            trigger.innerHTML = '';

            if (selectedValues.length === 0) {
                return; // CSS :empty content handles placeholder
            }

            if (isMulti) {
                selectedValues.forEach(val => {
                    const chip = document.createElement('span');
                    chip.className = 'tag-chip';

                    // Find option for color/display?
                    const opt = options.find(o => o.value === val);
                    chip.textContent = opt ? opt.label : val;

                    const x = document.createElement('span');
                    x.className = 'remove-tag';
                    x.textContent = '×';
                    x.onclick = (e) => {
                        e.stopPropagation();
                        removeValue(val);
                    };
                    chip.appendChild(x);
                    trigger.appendChild(chip);
                });
            } else {
                const val = selectedValues[0];
                const opt = options.find(o => o.value === val);
                if (opt && opt.icon) {
                    // Render icon
                    const iconHtml = renderIcon(opt.icon);
                    trigger.innerHTML = `<div style="display:flex;align-items:center;gap:6px;">${iconHtml} <span>${opt.label}</span></div>`;
                } else {
                    trigger.textContent = opt ? opt.label : val;
                }
            }

            // Update Hidden Input
            if (isMulti) hiddenInput.value = JSON.stringify(selectedValues);
            else hiddenInput.value = selectedValues[0] || '';
        };

        const renderOptions = (filter = '') => {
            optionsList.innerHTML = '';
            const lowerFilter = filter.toLowerCase();

            // Existing Options
            const filtered = options.filter(o => o.label.toLowerCase().includes(lowerFilter));

            filtered.forEach(opt => {
                const div = document.createElement('div');
                div.className = 'option-item';
                if (selectedValues.includes(opt.value)) div.classList.add('selected');

                const iconHtml = renderIcon(opt.icon);
                div.innerHTML = `${iconHtml}<span>${opt.label}</span>`;

                div.onclick = () => {
                    toggleValue(opt.value);
                    if (!isMulti) closeDropdown();
                };
                optionsList.appendChild(div);
            });

            // Create Option
            if (allowCreate && filter && !filtered.find(o => o.label.toLowerCase() === lowerFilter)) {
                const div = document.createElement('div');
                div.className = 'option-item';
                div.innerHTML = `<span>Create "<b>${filter}</b>"</span>`;
                div.onclick = () => {
                    addValue(filter); // Use text as value
                    closeDropdown();
                };
                optionsList.appendChild(div);
            }

            if (filtered.length === 0 && (!allowCreate || !filter)) {
                const div = document.createElement('div');
                div.style.padding = '8px';
                div.style.color = '#999';
                div.style.fontSize = '12px';
                div.textContent = 'No results';
                optionsList.appendChild(div);
            }
        };

        const renderIcon = (icon) => {
            if (!icon) return '';
            if (icon.type === 'emoji') return `<span class="option-icon">${icon.emoji}</span>`;
            if (icon.type === 'external' || icon.type === 'file') {
                const url = icon.external?.url || icon.file?.url;
                return `<img src="${url}" class="option-icon">`;
            }
            return '';
        };

        // Actions
        const addValue = (val) => {
            if (isMulti) {
                if (!selectedValues.includes(val)) selectedValues.push(val);
            } else {
                selectedValues = [val];
            }
            renderTrigger();
            searchInput.value = '';
            renderOptions();
        };

        const removeValue = (val) => {
            selectedValues = selectedValues.filter(v => v !== val);
            renderTrigger();
        };

        const toggleValue = (val) => {
            if (selectedValues.includes(val)) {
                if (isMulti) removeValue(val);
            } else {
                addValue(val);
            }
        };

        const openDropdown = () => {
            // Close others
            document.querySelectorAll('.select-dropdown.open').forEach(el => el.classList.remove('open'));
            dropdown.classList.add('open');
            searchInput.focus();
            renderOptions(searchInput.value);
        };

        const closeDropdown = () => {
            dropdown.classList.remove('open');
        };

        // Event Listeners
        trigger.onclick = (e) => {
            e.stopPropagation();
            if (dropdown.classList.contains('open')) closeDropdown();
            else openDropdown();
        };

        dropdown.onclick = (e) => e.stopPropagation();

        searchInput.addEventListener('input', (e) => {
            renderOptions(e.target.value);
        });

        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                if (allowCreate && searchInput.value) {
                    // Check if exact match exists, if so select it
                    const exact = options.find(o => o.label.toLowerCase() === searchInput.value.toLowerCase());
                    if (exact) toggleValue(exact.value);
                    else addValue(searchInput.value);

                    if (!isMulti) closeDropdown();
                }
            }
        });

        // Click outside to close (handled by showView clearing, and global listener below)
        document.addEventListener('click', (e) => {
            if (!wrapper.contains(e.target)) closeDropdown();
        });

        // Init
        renderTrigger();
    }

});
