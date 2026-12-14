<p align="center">
<img src="./assets/eventra-icon-animated.svg" width="120">
</p>

# Eventra CLI Plugin - Svelte

<p align="center">
  <a href="https://www.npmjs.com/package/@eventra_dev/cli-plugin-svelte"><img alt="npm version" src="https://img.shields.io/npm/v/@eventra_dev/cli-plugin-svelte.svg?style=flat-square&color=blue"></a>
  <a href="https://www.npmjs.com/package/@eventra_dev/cli-plugin-svelte"><img alt="npm downloads" src="https://img.shields.io/npm/dm/@eventra_dev/cli-plugin-svelte.svg?style=flat-square&color=blue"></a>
  <img alt="tests passing" src="https://img.shields.io/badge/tests-142%20passing-brightgreen?style=flat-square&logo=vitest&logoColor=white">
  <img alt="coverage" src="https://img.shields.io/badge/coverage-100%25-brightgreen?style=flat-square&logo=vitest&logoColor=white">
  <img alt="node" src="https://img.shields.io/node/v/@eventra_dev/cli-plugin-svelte?style=flat-square&color=darkgreen&logo=node.js&logoColor=white">
  <a href="https://www.typescriptlang.org/"><img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-ready-blue?style=flat-square&logo=typescript&logoColor=white"></a>
  <img alt="license" src="https://img.shields.io/npm/l/@eventra_dev/cli-plugin-svelte?style=flat-square&color=lightgrey">
</p>

Official [**Eventra CLI**](https://www.npmjs.com/package/@eventra_dev/eventra-cli) plugin - extracts `track()` calls from Svelte components (`.svelte`), so `eventra sync`/`check`/`watch` understand Svelte and SvelteKit code the same way they already understand plain TypeScript.

---

## Overview

The CLI core is framework-agnostic and only walks TypeScript and JavaScript files (`.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`, `.cjs`). This plugin teaches it `.svelte`: it parses each component with the real Svelte compiler ([`svelte/compiler`](https://www.npmjs.com/package/svelte)) - not a regex - and hands the CLI a single virtual TypeScript module per file, so every existing detection rule (direct SDK calls, function wrappers, cross-file propagation, dynamic-name reporting) applies to Svelte code without any Svelte-specific case in the core engine.

Svelte and SvelteKit `.svelte` files are handled the same way - SvelteKit routes/layouts/components are ordinary Svelte components.

---

## Installation

```bash
npm install -D @eventra_dev/cli-plugin-svelte @eventra_dev/eventra-cli
# or
pnpm add -D @eventra_dev/cli-plugin-svelte @eventra_dev/eventra-cli
```

Enable it in `eventra.json`:

```json
{
  "plugins": ["@eventra_dev/cli-plugin-svelte"],
  "sync": {
    "include": ["**/*.{ts,tsx,js,jsx}"],
    "exclude": ["node_modules", "dist", ".svelte-kit", ".git"]
  }
}
```

`sync.include` does **not** need `**/*.svelte` added manually - the plugin registers it via `includeGlobs`.

---

## What gets detected

### `<script>` / `<script context="module">`

Handled exactly like a regular `.ts` file - direct SDK calls, function wrappers, variables, ternaries, cross-file propagation all apply:

```svelte
<script lang="ts">
  import { Eventra } from "@eventra_dev/eventra-sdk";

  const tracker = new Eventra({ apiKey: "YOUR_PROJECT_API_KEY" });

  tracker.track("checkout.started");
</script>
```

`<script context="module">` (runs once, before any instance) and the instance `<script>` are merged into one module, module code first. Svelte 5 runes (`$state`, `$derived`, `$effect`, …) pass through untouched - they're ordinary JS/TS to the underlying compiler; `$props()` becomes the parameter of the component, see [Props of a component](#props-of-a-component-whatever-they-are-called).

### Template - literal event attributes

```svelte
<button event="checkout.cta">Pay</button>
```

### Template - dynamic event attributes

```svelte
<button event={computedEventName}>Pay</button>
```

The expression is copied as-is into the same module scope as the script. If it resolves to a real script-level constant, the event name is detected normally; otherwise it's reported as a **dynamic occurrence** (same mechanism as `tracker.track(someVariable)` in plain TypeScript) instead of being silently dropped.

Three forms are read: the literal (`event="..."`), the expression (`event={...}`) and the shorthand `{event}` (the same as `event={event}`). An interpolated string like `event="a-{b}"` is read as the template literal it is (`` `a-${b}` ``): when every `{...}` in it resolves to a constant the event is found, and when not it is reported as a dynamic occurrence, never dropped. A `{...spread}` that happens to carry an `event` is not read.

Other attributes are read the same way when the CLI names them (CLI 2.7.12 or later): `data-track="..."` and `data-track={expr}` with the `openpanel` preset in `sinks`, or any attribute from an `{ "attribute": "..." }` rule. An older CLI names none, and then only `event` is read.

`event` is recognized on any tag - plain elements, components, `{#if}`/`{:else if}`/`{:else}`, `{#each}`, `{#await}`/`{:then}`/`{:catch}`, `{#key}`, and slot content - since the plugin walks the whole template rather than special-casing specific block types.

### Template - inline event handlers

```svelte
<button on:click={() => trackFeature("checkout_click")}>Pay</button>
<button onclick={() => trackFeature("checkout_click")}>Pay</button>
```

Inline handlers in the markup are read too: the Svelte 4 style `on:event={...}` directive and the Svelte 5 `onevent={...}` attribute. The plugin parses with the Svelte 5 compiler (`svelte ^5` is its dependency), which also reads the older syntax; the tests cover both syntaxes, not separate Svelte 3 or 4 installs. The handler expression is copied into the same module scope as the script, so a call to `track()` or to one of your `functionWrappers` inside it is detected like any other call. A handler that only references a function (`on:click={handleClick}`) is covered through that function's own body in `<script>`; a bare `on:click` (event forwarding) has nothing to read.

---

### Props of a component, whatever they are called

The prop does not have to be named `event`. If a component sends one of its props to a tracking call, every place that uses the component with a value for that prop is an event:

```svelte
<!-- Button.svelte -->
<script>
  import { Eventra } from '@eventra_dev/eventra-sdk';
  const tracker = new Eventra({ apiKey: 'YOUR_KEY' });
  export let analyticsName;
</script>
<button on:click={() => tracker.track(analyticsName)}><slot /></button>

<!-- Page.svelte -->
<script>
  import Button from './Button.svelte';
</script>
<Button analyticsName="checkout.cta">Pay</Button>
```

Works with Svelte 4 props (`export let`, with defaults) and Svelte 5 (`let { a, b = 1 } = $props()` and `const props = $props()`), for default imports of `.svelte` files, `prop="text"`, `prop={expr}` and the `{prop}` shorthand, and follows a prop handed on to another component. Props the component never tracks are not events; a value that comes from an `{#each}` variable is reported as a dynamic occurrence.

**Not followed** (those components are scanned as before, so nothing is lost, but a prop that only they use is not found):

- Directives on the component. A `{...obj}` spread on a component is read, in its place among the props, when `obj` is an object the analysis can see into.
- Mixed attribute values (`y="p-{x}"`).
- `<svelte:component this={X}>`.
- `$$props` and `$$restProps`.
- A component whose instance script has an `export default`, an `export *`, an `export let { a } = ...` or an import after other code.

A value the CLI cannot resolve to a plain string (an `{#each}` variable, a prop of the page itself) is listed under "Dynamic event names" instead of becoming an event, with the reason (`env`, `variable`, `template`, `call`, `expression`). The tracking call inside the component itself is listed apart, under "Inside a wrapper", because what it tracks is whatever each caller passes; the callers that pass a literal are still found.

### Template - other code

Besides handlers, every expression in the markup is read: `{expr}`, `{@html expr}` and `{@const x = expr}`, the expressions of `{#if}`, `{#each}` (and its key), `{#key}` and `{#await}`, the expressions of `use:`, `class:`, `transition:` and `animation:` directives and `{...spread}`, and expressions inside attribute values (`class={cls()}`, `href="/p/{id()}"`). `bind:` directives are variables, not code, and are skipped.

## Scripts that do not parse

A script the Svelte compiler cannot parse skips the whole file, and the CLI names the line the compiler points at.

## Svelte 5 markup

Every expression in the markup is read, including `{@attach expr}`, the call of `{@render fn(arg)}` with its arguments, and a default value in a snippet parameter (`{#snippet row(item = track("x"))}`).

## SvelteKit

A SvelteKit project's `tsconfig.json` extends `.svelte-kit/tsconfig.json`, which `svelte-kit sync` generates. A fresh checkout (CI) does not have it, so `$lib/...` imports are not followed and calls through them are missed. Run `npx svelte-kit sync` before `eventra sync` or `eventra check`; the CLI warns when an extended `tsconfig.json` is missing.

## Configuration

No plugin-specific config - it activates purely by being listed in `eventra.json`'s `plugins` array (see [Installation](#installation)).

---

## Plugin contract

```ts
export interface CliPluginSvelte {
  readonly id: string;
  readonly version: string;
  readonly includeGlobs: readonly string[];
  readonly staticSinks?: readonly CliPluginStaticCalleeSink[];
  match(path: string): boolean;
  transform(input: { path: string; source: string }): Promise<{
    modules: Array<{ path: string; content: string }>;
  }>;
}
```

No dependency on `@eventra_dev/eventra-cli` - the CLI adapts this shape internally. `.svelte` → one virtual `.svelte.ts` module (compiled script content, then a function wrapping synthetic calls for every template `event="..."` binding and the inline handler expressions). `staticSinks` describes those synthetic calls; the CLI builds its own sink detector from them. See [`@eventra_dev/eventra-cli`'s plugin docs](https://www.npmjs.com/package/@eventra_dev/eventra-cli#plugin-contract-for-authors) for the full external-plugin contract.

---

## Requirements

- Node.js 18+
- `@eventra_dev/eventra-cli` as the host CLI

---

## Test Coverage

**100% statement/branch/function/line coverage** (v8 provider, `pnpm test:coverage`), enforced via a `coverage.thresholds` block in `vitest.config.ts`.

**145 unit tests** (vitest), covering:

| Area | Covers |
|---|---|
| SFC parsing | `context="module"` + instance merge order, comment safety, syntax-error reporting |
| Template - literal | Nested elements, `{#if}`/`{:else if}`/`{:else}`, `{#each}`, `{#await}`/`{:then}`/`{:catch}`, `{#key}`, slots, components |
| Template - dynamic | Raw expression passthrough, resolution through the merged script scope |
| Template - inline handlers | `on:click={...}` and `onclick={...}` expressions, bare `on:click` ignored, virtual module output |
| Edge cases | Empty `event=""`, boolean-shorthand `event`, interpolated `event="a-{b}"` |
| Svelte 5 runes | Runes pass through; `$props()` (destructured or as an object) and `export let` become the component's props |
| Virtual module output | Single combined `.svelte.ts`, export stub when script/template are empty; always a module, so two components with the same top-level name (`const e`) each keep their own |
| Named attributes | `data-track` read like `event`, literal and bound, when the CLI names it; only `event` when it does not |
| Plugin contract | `match()`, `includeGlobs`, `staticSinks`, `transform()` |

Run locally:

```bash
pnpm --filter @eventra_dev/cli-plugin-svelte test
pnpm --filter @eventra_dev/cli-plugin-svelte test:coverage
```

---

## License

MIT, copyright (c) 2026 [Yuriy Korolik](https://github.com/and-1991). See [LICENSE](LICENSE).
