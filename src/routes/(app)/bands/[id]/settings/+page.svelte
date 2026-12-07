<script lang="ts">
	import { enhance } from '$app/forms';
	import MemberRow from '#lib/components/bands/MemberRow.svelte';
	import LogoUpload from '#lib/components/ui/LogoUpload.svelte';
	import Toast from '#lib/components/ui/Toast.svelte';

	let { data, form } = $props();

	let toast: Toast;
	let inviteUrl = $state('');
	let showInviteUrl = $state(false);

	async function copyToClipboard() {
		try {
			await navigator.clipboard.writeText(inviteUrl);
			toast.show('Invite link copied', { variant: 'success' });
		} catch {
			// Fallback: select the input text
			const input = document.querySelector<HTMLInputElement>('#invite-url-input');
			if (input) {
				input.select();
				toast.show('Select and copy the link');
			}
		}
	}

	let bandName = $state('');
	let nameSaved = $state(false);
	let confirmDelete = $state(false);
	let deleting = $state(false);

	// Sync band name only when the SERVER value actually changes — an
	// refreshAll elsewhere gives `data` a new reference with the same
	// values, and unconditionally syncing would wipe in-progress typing.
	let lastServerBandName: string | undefined;
	$effect(() => {
		const serverName = data.band?.name ?? '';
		if (serverName !== lastServerBandName) {
			lastServerBandName = serverName;
			bandName = serverName;
		}
	});
</script>

<svelte:head>
	<title>Settings · {data.band.name}</title>
</svelte:head>

<div class="page-frame">
	<h1 class="font-display text-3xl text-surface-900 dark:text-surface-100">Band Settings</h1>

	<!-- Members: who's in the band, and the way to bring someone in. First, because it's
	     what people come here for more often than a new name or logo. -->
	<section id="members" class="mt-8 scroll-mt-6" aria-labelledby="members-title">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<h2 id="members-title" class="font-display text-lg text-surface-900 dark:text-surface-100">
				Members
			</h2>

			{#if data.isOwner}
				<form
					method="POST"
					action="?/createInvite"
					use:enhance={() => {
						return async ({ result, update }) => {
							if (result.type === 'success' && result.data?.inviteUrl) {
								inviteUrl = result.data.inviteUrl as string;
								showInviteUrl = true;
								toast.show('Invite link generated', { variant: 'success' });
							} else {
								await update();
							}
						};
					}}
				>
					<button
						type="submit"
						class="focus-live inline-flex items-center gap-1.5 rounded-lg bg-accent-500 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-accent-600"
					>
						<svg
							xmlns="http://www.w3.org/2000/svg"
							width="16"
							height="16"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71" />
							<path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71" />
						</svg>
						Generate invite link
					</button>
				</form>
			{/if}
		</div>

		{#if form?.error}
			<div
				role="alert"
				class="mt-4 rounded-lg border border-danger-200 bg-danger-50 px-4 py-3 text-sm text-danger-700 dark:border-danger-800 dark:bg-danger-900/20 dark:text-danger-300"
			>
				{form.error}
			</div>
		{/if}

		{#if showInviteUrl && inviteUrl}
			<div
				class="mt-4 rounded-lg border border-accent-200 bg-accent-50 p-4 dark:border-accent-800 dark:bg-accent-900/20"
			>
				<p class="mb-2 text-sm font-medium text-accent-800 dark:text-accent-300">
					Share this one-time invite link:
				</p>
				<div class="flex gap-2">
					<input
						id="invite-url-input"
						type="text"
						readonly
						value={inviteUrl}
						class="flex-1 rounded-md border border-accent-300 bg-surface-50 px-3 py-1.5 text-sm text-surface-900 dark:border-accent-700 dark:bg-surface-800 dark:text-surface-100"
					/>
					<button
						type="button"
						onclick={copyToClipboard}
						class="rounded-md bg-accent-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-600"
					>
						Copy
					</button>
				</div>
				<p class="mt-2 text-xs text-accent-600 dark:text-accent-400">
					This link can only be used once and expires in 7 days.
				</p>
			</div>
		{/if}

		<div class="mt-3 space-y-2">
			{#each data.members as member (member.id)}
				<MemberRow
					{member}
					isOwner={data.isOwner}
					currentUserId={data.currentUserId}
					bandId={data.band.id}
				/>
			{/each}
		</div>
	</section>

	<div
		class="mt-10 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:items-start"
	>
		<!-- Band Name -->
		<section>
			<h2 class="font-display text-lg text-surface-900 dark:text-surface-100">General</h2>
			<div
				class="mt-3 space-y-4 rounded-xl border border-surface-200 bg-surface-50 p-4 dark:border-surface-800 dark:bg-surface-900"
			>
				{#if data.isOwner}
					<form
						method="POST"
						action="?/updateBand"
						use:enhance={() => {
							return async ({ update }) => {
								await update();
								nameSaved = true;
								setTimeout(() => (nameSaved = false), 2000);
							};
						}}
					>
						<label
							class="block text-sm font-medium text-surface-700 dark:text-surface-300"
							for="band_name"
						>
							Band name
						</label>
						<div class="mt-2 flex gap-2">
							<input
								type="text"
								id="band_name"
								name="name"
								bind:value={bandName}
								placeholder="Band name"
								class="focus-live flex-1 rounded-lg border border-surface-300 bg-transparent px-3 py-2 text-sm text-surface-900 placeholder-surface-500 dark:border-surface-600 dark:text-surface-100 dark:placeholder-surface-300"
							/>
							<button
								type="submit"
								class="rounded-lg bg-accent-500 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-600 dark:bg-accent-600 dark:hover:bg-accent-500"
							>
								{nameSaved ? 'Saved!' : 'Save'}
							</button>
						</div>
					</form>
				{:else}
					<div>
						<p class="text-sm font-medium text-surface-700 dark:text-surface-300">Band name</p>
						<p class="mt-1 text-sm text-surface-900 dark:text-surface-100">{data.band?.name}</p>
					</div>
				{/if}
			</div>
		</section>

		<!-- Logo: tall, so it takes the right column and the danger zone stays under General.
		     Phones keep this order, so deleting the band always comes last. -->
		<section class="lg:col-start-2 lg:row-span-2 lg:row-start-1">
			<h2 class="font-display text-lg text-surface-900 dark:text-surface-100">Logo</h2>
			<div
				class="mt-3 space-y-6 rounded-xl border border-surface-200 bg-surface-50 p-4 dark:border-surface-800 dark:bg-surface-900"
			>
				{#if data.isOwner}
					<LogoUpload
						currentLogoUrl={data.band?.logo_url ?? null}
						userId={data.band?.id ?? ''}
						table="bands"
						storagePath={`bands/${data.band?.id}/logo.{ext}`}
						label="Band logo, shown in the app"
					/>
					<LogoUpload
						currentLogoUrl={data.band?.logo_dark_url ?? null}
						userId={data.band?.id ?? ''}
						table="bands"
						storagePath={`bands/${data.band?.id}/logo-dark.{ext}`}
						column="logo_dark_url"
						label="Dark logo, used on printed sheets and share pages (white background). Falls back to the main logo if empty."
						previewOnLight
					/>
				{:else if data.band?.logo_url || data.band?.logo_dark_url}
					<div class="flex items-center justify-center gap-6 p-4">
						{#if data.band?.logo_url}
							<img src={data.band.logo_url} alt="Band logo" class="max-h-24 w-auto rounded" />
						{/if}
						{#if data.band?.logo_dark_url}
							<img
								src={data.band.logo_dark_url}
								alt="Band logo (dark variant)"
								class="max-h-24 w-auto rounded bg-white p-2"
							/>
						{/if}
					</div>
				{:else}
					<p class="text-sm text-surface-500 dark:text-surface-300">No logo uploaded.</p>
				{/if}
			</div>
		</section>

		<!-- Danger Zone (owner only) -->
		{#if data.isOwner}
			<section>
				<h2 class="text-sm font-semibold tracking-wider text-danger-500 uppercase">Danger Zone</h2>
				<div
					class="mt-3 rounded-xl border border-danger-200 bg-surface-50 p-4 dark:border-danger-900 dark:bg-surface-900"
				>
					{#if !confirmDelete}
						<div class="flex items-center justify-between">
							<div>
								<p class="text-sm font-medium text-surface-700 dark:text-surface-300">
									Delete band
								</p>
								<p class="text-xs text-surface-500 dark:text-surface-300">
									Permanently delete this band and all its data.
								</p>
							</div>
							<button
								onclick={() => (confirmDelete = true)}
								class="rounded-lg border border-danger-300 px-4 py-2 text-sm font-medium text-danger-600 transition-colors hover:bg-danger-50 dark:border-danger-800 dark:text-danger-300 dark:hover:bg-danger-900/30"
							>
								Delete band
							</button>
						</div>
					{:else}
						<div class="space-y-3">
							<p class="text-sm font-medium text-danger-600 dark:text-danger-300">
								Are you sure? This will permanently delete <strong>{data.band?.name}</strong> and all
								its songs, setlists, and members. This cannot be undone.
							</p>
							<div class="flex gap-2">
								<form
									method="POST"
									action="?/deleteBand"
									use:enhance={() => {
										deleting = true;
										return async ({ update }) => {
											await update();
											deleting = false;
										};
									}}
								>
									<button
										type="submit"
										disabled={deleting}
										class="rounded-lg bg-danger-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-danger-700 disabled:opacity-50"
									>
										{deleting ? 'Deleting...' : 'Yes, delete band'}
									</button>
								</form>
								<button
									onclick={() => (confirmDelete = false)}
									class="rounded-lg bg-surface-200 px-4 py-2 text-sm font-medium text-surface-700 transition-colors hover:bg-surface-300 dark:bg-surface-700 dark:text-surface-300 dark:hover:bg-surface-600"
								>
									Cancel
								</button>
							</div>
						</div>
					{/if}
				</div>
			</section>
		{/if}
	</div>
</div>

<Toast bind:this={toast} />
