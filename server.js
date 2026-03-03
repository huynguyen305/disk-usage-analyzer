const express = require('express');
const path = require('path');
const fs = require('fs');
const { promisify } = require('util');

const app = express();
const PORT = 3000;

// Serve static files from public/
app.use(express.static(path.join(__dirname, 'public')));

/**
 * Recursively calculate the total size of a directory.
 * Returns { size, fileCount }
 */
async function getDirSize(dirPath) {
	let totalSize = 0;
	let fileCount = 0;

	try {
		const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });

		const tasks = entries.map(async (entry) => {
			const fullPath = path.join(dirPath, entry.name);
			try {
				if (entry.isFile()) {
					const stat = await fs.promises.stat(fullPath);
					totalSize += stat.size;
					fileCount += 1;
				} else if (entry.isDirectory()) {
					const sub = await getDirSize(fullPath);
					totalSize += sub.size;
					fileCount += sub.fileCount;
				}
			} catch {
				// Skip files/dirs we can't access (permission denied, etc.)
			}
		});

		await Promise.all(tasks);
	} catch {
		// Skip if we can't read the directory
	}

	return { size: totalSize, fileCount };
}

/**
 * GET /api/scan?path=<directory>
 * Returns JSON array of { name, path, size, fileCount } for each immediate subfolder
 */
app.get('/api/scan', async (req, res) => {
	const targetPath = req.query.path;

	if (!targetPath) {
		return res.status(400).json({ error: 'Missing "path" query parameter.' });
	}

	// Normalize the path
	const resolvedPath = path.resolve(targetPath);

	// Check if the path exists and is a directory
	try {
		const stat = await fs.promises.stat(resolvedPath);
		if (!stat.isDirectory()) {
			return res.status(400).json({ error: `"${resolvedPath}" is not a directory.` });
		}
	} catch (err) {
		return res.status(400).json({ error: `Cannot access "${resolvedPath}": ${err.message}` });
	}

	try {
		const entries = await fs.promises.readdir(resolvedPath, { withFileTypes: true });
		const subfolders = entries.filter((e) => e.isDirectory());

		// Also calculate loose files in the root (files not in subfolders)
		const looseFiles = entries.filter((e) => e.isFile());
		let looseSize = 0;
		let looseCount = 0;
		for (const file of looseFiles) {
			try {
				const stat = await fs.promises.stat(path.join(resolvedPath, file.name));
				looseSize += stat.size;
				looseCount += 1;
			} catch {
				// skip
			}
		}

		// Scan each subfolder in parallel (with concurrency limit)
		const CONCURRENCY = 8;
		const results = [];
		for (let i = 0; i < subfolders.length; i += CONCURRENCY) {
			const batch = subfolders.slice(i, i + CONCURRENCY);
			const batchResults = await Promise.all(
				batch.map(async (sub) => {
					const subPath = path.join(resolvedPath, sub.name);
					const { size, fileCount } = await getDirSize(subPath);
					return {
						name: sub.name,
						path: subPath,
						size,
						fileCount,
					};
				})
			);
			results.push(...batchResults);
		}

		// Add loose files entry if any
		if (looseCount > 0) {
			results.push({
				name: '(files in root)',
				path: resolvedPath,
				size: looseSize,
				fileCount: looseCount,
			});
		}

		// Sort by size descending by default
		results.sort((a, b) => b.size - a.size);

		res.json({
			scannedPath: resolvedPath,
			totalSize: results.reduce((sum, r) => sum + r.size, 0),
			totalFolders: subfolders.length,
			totalFiles: results.reduce((sum, r) => sum + r.fileCount, 0),
			items: results,
		});
	} catch (err) {
		res.status(500).json({ error: `Scan failed: ${err.message}` });
	}
});

app.listen(PORT, () => {
	console.log(`✨ Disk Usage Analyzer running at http://localhost:${PORT}`);
});
