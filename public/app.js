/**
 * Disk Usage Analyzer — Frontend Logic
 */
(function () {
	'use strict';

	// DOM elements
	const pathInput = document.getElementById('pathInput');
	const scanBtn = document.getElementById('scanBtn');
	const summaryCards = document.getElementById('summaryCards');
	const loadingSection = document.getElementById('loadingSection');
	const errorSection = document.getElementById('errorSection');
	const errorMsg = document.getElementById('errorMsg');
	const resultsSection = document.getElementById('resultsSection');
	const resultsBody = document.getElementById('resultsBody');
	const emptySection = document.getElementById('emptySection');
	const filterInput = document.getElementById('filterInput');

	// Summary value elements
	const totalSizeEl = document.getElementById('totalSize');
	const totalFoldersEl = document.getElementById('totalFolders');
	const totalFilesEl = document.getElementById('totalFiles');
	const scanPathEl = document.getElementById('scanPath');

	// State
	let scanData = null; // { scannedPath, totalSize, totalFolders, totalFiles, items }
	let sortKey = 'size';
	let sortAsc = false;

	// ===== Utilities =====

	function formatSize(bytes) {
		if (bytes === 0) return '0 B';
		const units = ['B', 'KB', 'MB', 'GB', 'TB'];
		const i = Math.floor(Math.log(bytes) / Math.log(1024));
		const val = bytes / Math.pow(1024, i);
		return val.toFixed(i === 0 ? 0 : val < 10 ? 2 : 1) + ' ' + units[i];
	}

	function formatNumber(n) {
		return n.toLocaleString();
	}

	// ===== UI State Helpers =====

	function showOnly(section) {
		[loadingSection, errorSection, resultsSection, emptySection, summaryCards].forEach(
			(el) => (el.style.display = 'none')
		);
		if (section) section.style.display = '';
	}

	function showError(msg) {
		showOnly(errorSection);
		errorMsg.textContent = msg;
	}

	function showLoading() {
		showOnly(loadingSection);
		summaryCards.style.display = 'none';
	}

	function showResults() {
		summaryCards.style.display = '';
		resultsSection.style.display = '';
		loadingSection.style.display = 'none';
		errorSection.style.display = 'none';
		emptySection.style.display = 'none';
	}

	// ===== Scan =====

	async function performScan() {
		const targetPath = pathInput.value.trim();
		if (!targetPath) {
			pathInput.focus();
			return;
		}

		scanBtn.disabled = true;
		showLoading();

		try {
			const resp = await fetch(`/api/scan?path=${encodeURIComponent(targetPath)}`);
			const data = await resp.json();

			if (!resp.ok) {
				showError(data.error || 'Scan failed.');
				scanBtn.disabled = false;
				return;
			}

			scanData = data;
			populateSummary(data);
			renderTable();
			showResults();
		} catch (err) {
			showError('Network error: Could not reach the server.');
		}

		scanBtn.disabled = false;
	}

	// ===== Summary Cards =====

	function populateSummary(data) {
		totalSizeEl.textContent = formatSize(data.totalSize);
		totalFoldersEl.textContent = formatNumber(data.totalFolders);
		totalFilesEl.textContent = formatNumber(data.totalFiles);
		scanPathEl.textContent = data.scannedPath;
		scanPathEl.title = data.scannedPath;
	}

	// ===== Table Rendering =====

	function renderTable() {
		if (!scanData) return;

		const filter = filterInput.value.trim().toLowerCase();
		let items = scanData.items;

		// Filter
		if (filter) {
			items = items.filter((item) => item.name.toLowerCase().includes(filter));
		}

		// Sort
		items = [...items].sort((a, b) => {
			let cmp = 0;
			if (sortKey === 'name') {
				cmp = a.name.localeCompare(b.name);
			} else if (sortKey === 'size') {
				cmp = a.size - b.size;
			} else if (sortKey === 'fileCount') {
				cmp = a.fileCount - b.fileCount;
			}
			return sortAsc ? cmp : -cmp;
		});

		// Find max size for bar scaling
		const maxSize = items.length > 0 ? Math.max(...items.map((i) => i.size)) : 1;

		// Build rows
		resultsBody.innerHTML = items
			.map((item, idx) => {
				const rank = idx + 1;
				const rankClass =
					rank === 1 ? 'top-1' : rank === 2 ? 'top-2' : rank === 3 ? 'top-3' : '';
				const barWidth = maxSize > 0 ? (item.size / maxSize) * 100 : 0;
				const isRoot = item.name === '(files in root)';

				return `
        <tr>
          <td class="td-rank ${rankClass}">${rank}</td>
          <td class="td-name">
            <span class="folder-icon">${isRoot ? '📄' : '📁'}</span>${escapeHtml(item.name)}
          </td>
          <td class="td-size">${formatSize(item.size)}</td>
          <td class="td-bar">
            <div class="bar-container">
              <div class="bar-fill" style="width:${barWidth.toFixed(1)}%"></div>
            </div>
          </td>
          <td class="td-files">${formatNumber(item.fileCount)}</td>
        </tr>`;
			})
			.join('');
	}

	function escapeHtml(str) {
		const div = document.createElement('div');
		div.textContent = str;
		return div.innerHTML;
	}

	// ===== Sorting =====

	function handleSort(e) {
		const th = e.target.closest('th.sortable');
		if (!th) return;

		const key = th.dataset.sort;
		if (sortKey === key) {
			sortAsc = !sortAsc;
		} else {
			sortKey = key;
			sortAsc = key === 'name'; // name defaults to ascending, others descending
		}

		// Update header visuals
		document.querySelectorAll('th.sortable').forEach((el) => {
			el.classList.remove('active');
			el.querySelector('.sort-icon').textContent = '';
		});
		th.classList.add('active');
		th.querySelector('.sort-icon').textContent = sortAsc ? '▲' : '▼';

		renderTable();
	}

	// ===== Event Listeners =====

	scanBtn.addEventListener('click', performScan);

	pathInput.addEventListener('keydown', (e) => {
		if (e.key === 'Enter') performScan();
	});

	document.querySelector('thead').addEventListener('click', handleSort);

	filterInput.addEventListener('input', () => {
		renderTable();
	});

	// Quick path buttons
	document.querySelectorAll('.quick-btn').forEach((btn) => {
		btn.addEventListener('click', () => {
			pathInput.value = btn.dataset.path;
			performScan();
		});
	});
})();
