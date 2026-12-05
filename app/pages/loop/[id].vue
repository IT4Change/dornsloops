<script setup lang="ts">
  import type { LoopSource } from '~/types/loop'

  const route = useRoute()
  const router = useRouter()
  const { byId, neighbours, setTag } = useLoops()

  const loop = computed(() => byId(Number(route.params.id)))

  watchEffect(() => {
    if (!loop.value) {
      throw createError({
        statusCode: 404,
        statusMessage: 'Diesen Loop gibt es hier nicht.',
        fatal: true,
      })
    }
  })

  const around = computed(() => neighbours(Number(route.params.id)))

  const absolute = useAbsoluteUrl()

  /** Shown underneath the title in a link preview. */
  const summary = computed(() => {
    if (!loop.value) {
      return ''
    }
    const tags = loop.value.tags.slice(0, 4).join(', ')
    const facts = `${formatDuration(loop.value.duration)} · ${loop.value.source.uploader}`
    return tags ? `${facts} · ${tags}` : facts
  })

  useSeoMeta({
    title: () => loop.value?.title ?? '',
    description: summary,
    ogTitle: () => loop.value?.title ?? '',
    ogDescription: summary,
    ogType: 'video.other',
    ogUrl: () => absolute(`/loop/${loop.value?.id}`),
    ogImage: () => absolute(loop.value?.poster ?? ''),
    ogImageWidth: () => loop.value?.width,
    ogImageHeight: () => loop.value?.height,
    ogImageAlt: () => loop.value?.title ?? '',
    // Lets Discord & co. play the loop right in the preview instead of showing
    // a still image.
    ogVideo: () => absolute(loop.value?.video ?? ''),
    ogVideoType: 'video/mp4',
    ogVideoWidth: () => loop.value?.width,
    ogVideoHeight: () => loop.value?.height,
    twitterCard: 'summary_large_image',
    twitterTitle: () => loop.value?.title ?? '',
    twitterDescription: summary,
    twitterImage: () => absolute(loop.value?.poster ?? ''),
  })

  /**
   * Both the zone and the language are pinned: the page is prerendered on a build host
   * running in UTC (`deploy.sh`) and hydrated in whatever zone the reader sits in, so an
   * implicit zone makes a timestamp near midnight render as two different days — visibly,
   * and as a hydration mismatch. Berlin is the zone the loops are posted in, and the rest
   * of the page is German anyway.
   */
  const postedOn = computed(() =>
    loop.value
      ? new Date(loop.value.source.postedAt).toLocaleDateString('de-DE', {
          timeZone: 'Europe/Berlin',
        })
      : '',
  )

  /**
   * `pr0gramm.com/7058305` — built from the URL rather than from `loop.id`, so a loop
   * whose audio comes from a second post labels both rows the same way.
   */
  function sourceLabel(source: LoopSource) {
    return `${source.platform}.com/${source.url.split('/').pop() ?? ''}`
  }

  /** Filtering from a detail page only makes sense back on the wall. */
  function filterByTag(tag: string) {
    setTag(tag)
    router.push('/')
  }

  function onKeydown(event: KeyboardEvent) {
    // A modifier makes it a browser shortcut: Ctrl+D bookmarks, Alt+← goes back in history.
    if (
      (event.target as HTMLElement).tagName === 'INPUT' ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    ) {
      return
    }

    const next = around.value.next ? `/loop/${around.value.next.id}` : undefined
    const previous = around.value.previous ? `/loop/${around.value.previous.id}` : undefined
    // A and D are pr0gramm's keys for the same steps. Folded like M in the player, because
    // Shift or CapsLock turn `event.key` into the capital.
    const targets: Record<string, string | undefined> = {
      arrowright: next,
      d: next,
      arrowleft: previous,
      a: previous,
      escape: '/',
    }
    const target = targets[event.key.toLowerCase()]
    if (!target) {
      return
    }

    event.preventDefault()
    router.push(target)
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <article v-if="loop" class="detail">
    <nav class="detail__nav">
      <NuxtLink class="button" to="/" title="Zurück zur Wand (Esc)"> ← Alle Loops </NuxtLink>
      <span class="detail__position">{{ around.position }} / {{ around.total }}</span>
      <span class="detail__steps">
        <NuxtLink
          v-if="around.previous"
          class="button"
          :to="`/loop/${around.previous.id}`"
          title="Vorheriger Loop (← / A)"
          >◀</NuxtLink
        >
        <NuxtLink
          v-if="around.next"
          class="button"
          :to="`/loop/${around.next.id}`"
          title="Nächster Loop (→ / D)"
          >▶</NuxtLink
        >
      </span>
    </nav>

    <LoopPlayer :loop="loop" />

    <header class="detail__head">
      <h1 class="detail__title">{{ loop.title }}</h1>
      <p class="detail__facts">
        {{ formatDuration(loop.duration) }} · {{ loop.width }}×{{ loop.height }}
      </p>
    </header>

    <ul v-if="loop.tags.length" class="detail__tags">
      <li v-for="tag in loop.tags" :key="tag">
        <button class="button detail__tag" type="button" @click="filterByTag(tag)">
          {{ tag }}
        </button>
      </li>
    </ul>

    <dl class="detail__source">
      <dt>{{ loop.audioFix ? 'Bild' : 'Quelle' }}</dt>
      <dd>
        <a :href="loop.source.url" target="_blank" rel="noopener noreferrer">
          {{ sourceLabel(loop.source) }} ↗
        </a>
      </dd>

      <template v-if="loop.audioFix">
        <dt>Ton</dt>
        <dd>
          <a :href="loop.audioFix.source.url" target="_blank" rel="noopener noreferrer">
            {{ sourceLabel(loop.audioFix.source) }} ↗
          </a>
          · {{ loop.audioFix.source.uploader }}
          <p class="detail__note">{{ loop.audioFix.reason }}</p>
        </dd>
      </template>

      <template v-if="loop.edit">
        <dt>Schnitt</dt>
        <dd>{{ loop.edit.reason }}</dd>
      </template>

      <dt>Hochgeladen von</dt>
      <dd>{{ loop.source.uploader }}</dd>

      <dt>Hochgeladen am</dt>
      <dd>{{ postedOn }}</dd>

      <template v-if="loop.source.original">
        <dt>Originalquelle</dt>
        <dd>{{ loop.source.original }}</dd>
      </template>
    </dl>
  </article>
</template>

<style scoped>
  .detail {
    /* \`.app\` is a flex column, where auto margins cancel the stretch: without an explicit
       width the article shrinks to its content — the video's own size — and the
       navigation above it moves from loop to loop. */
    width: 100%;
    max-width: 1100px;
    margin: 0 auto;
    padding: 1.25rem;
  }

  /* Three tracks rather than \`space-between\`, so the counter stays centred whatever
     width the buttons on either side happen to have. */
  .detail__nav {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    gap: 0.75rem;
    align-items: center;
    margin-bottom: 1rem;
  }

  .detail__nav a {
    text-decoration: none;
  }

  .detail__position {
    color: var(--fg-muted);
    font-variant-numeric: tabular-nums;
    font-size: 0.85rem;
  }

  .detail__nav > :first-child {
    justify-self: start;
  }

  .detail__steps {
    justify-self: end;
    display: flex;
    gap: 0.4rem;
  }

  .detail__head {
    margin: 1.25rem 0 0.75rem;
  }

  .detail__title {
    margin: 0;
    font-size: 1.3rem;
    line-height: 1.3;
  }

  .detail__facts {
    margin: 0.2rem 0 0;
    color: var(--fg-muted);
    font-variant-numeric: tabular-nums;
    font-size: 0.85rem;
  }

  .detail__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin: 0 0 1.5rem;
    padding: 0;
    list-style: none;
  }

  .detail__tag {
    padding: 0.25rem 0.6rem;
    font-size: 0.8rem;
  }

  .detail__source {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 0.35rem 1rem;
    margin: 0;
    padding-top: 1rem;
    border-top: 1px solid var(--border);
    font-size: 0.85rem;
  }

  .detail__source dt {
    color: var(--fg-muted);
  }

  .detail__source dd {
    margin: 0;
  }

  .detail__note {
    margin: 0.2rem 0 0;
    color: var(--fg-muted);
    line-height: 1.45;
  }

  .detail__source a {
    text-decoration: none;
  }

  .detail__source a:hover {
    text-decoration: underline;
  }
</style>
