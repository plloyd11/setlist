/**
 * The release notes in src/lib/releases.ts are where Setlist's version comes from. This
 * checks them, and tags a release.
 *
 *   pnpm check:releases   check only: CI runs this
 *   pnpm release          check, then tag the newest release vX.Y.Z on main
 *
 * The checks: every release has a MAJOR.MINOR.PATCH version, a plain date, a title and
 * something it changed; newest first, with none listed twice; and package.json is on
 * the newest version.
 *
 * Node loads the .ts file itself (type stripping), which is why releases.ts is plain
 * data with no imports. Node 24 strips types by default; 22.17 needs the flag that the
 * package.json scripts pass.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const { RELEASES } = await import(new URL('src/lib/releases.ts', root).href);
const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function fail(message) {
	console.error(message);
	process.exit(1);
}

/** Negative when a is older */
function compare(a, b) {
	const x = VERSION.exec(a).slice(1).map(Number);
	const y = VERSION.exec(b).slice(1).map(Number);
	return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

function isDate(value) {
	if (!DATE.test(value ?? '')) return false;
	const date = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

const problems = [];
if (!Array.isArray(RELEASES) || RELEASES.length === 0) fail('There are no releases.');

const listed = new Set();
RELEASES.forEach((release, i) => {
	const name = release.version || `Release ${i + 1}`;
	const versioned = VERSION.test(release.version ?? '');
	if (!versioned) problems.push(`${name}: the version isn't MAJOR.MINOR.PATCH.`);
	if (listed.has(release.version)) problems.push(`${name} is listed twice.`);
	listed.add(release.version);
	if (!isDate(release.date)) problems.push(`${name}: the date isn't a real YYYY-MM-DD.`);
	if (!release.title?.trim()) problems.push(`${name} has no title.`);

	const changes = [...(release.new ?? []), ...(release.improved ?? []), ...(release.fixed ?? [])];
	if (changes.length === 0) problems.push(`${name} doesn't say what changed.`);
	if (changes.some((change) => typeof change !== 'string' || !change.trim())) {
		problems.push(`${name} has an empty change.`);
	}

	const newer = RELEASES[i - 1];
	if (newer && versioned && VERSION.test(newer.version ?? '')) {
		if (compare(newer.version, release.version) <= 0) {
			problems.push(`${newer.version} is listed above ${release.version}: newest goes first.`);
		}
		if (isDate(newer.date) && isDate(release.date) && newer.date < release.date) {
			problems.push(`${newer.version} is dated before ${release.version}.`);
		}
	}
});

const latest = RELEASES[0];
if (pkg.version !== latest.version) {
	problems.push(
		`package.json says ${pkg.version}, but the newest release is ${latest.version}. Give them the same version.`
	);
}

if (problems.length > 0) {
	fail(`The release notes need fixing:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
}

if (process.argv.includes('--check')) {
	console.log(`Release notes are in order: ${latest.version}, ${RELEASES.length} releases.`);
	process.exit(0);
}

// Tag it

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const tag = `v${latest.version}`;

if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') {
	fail(`Releases are tagged on main, which is what Netlify deploys. Switch to main first.`);
}
if (git('status', '--porcelain')) {
	fail(`Commit everything first: ${tag} marks a commit, and work in progress wouldn't be in it.`);
}
if (git('tag', '--list', tag)) {
	fail(`${tag} is already tagged. Add the next release at the top of src/lib/releases.ts.`);
}

const groups = [
	['New', latest.new],
	['Improved', latest.improved],
	['Fixed', latest.fixed]
].filter(([, items]) => items?.length);

const message = [
	`Setlist ${latest.version}: ${latest.title}`,
	latest.summary,
	...groups.map(([label, items]) => `${label}\n${items.map((item) => `- ${item}`).join('\n')}`)
]
	.filter(Boolean)
	.join('\n\n');

execFileSync('git', ['tag', '--annotate', '--cleanup=whitespace', '--file=-', tag], {
	cwd: root,
	input: `${message}\n`
});

console.log(`Tagged ${tag} on ${git('rev-parse', '--short', 'HEAD')}: ${latest.title}

Push it with:
  git push origin ${tag}

and, if you want it on GitHub's Releases page too:
  gh release create ${tag} --title "Setlist ${latest.version}" --notes-from-tag`);
