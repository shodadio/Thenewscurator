# Server-held keys

## Problem Statement

Every AI feature asks the reader for a key in Settings, on every device they open the app on. The owner of this deployment retypes the same key per device and tests it each time before an edition can be built.

The deployment already carries its own key for source discovery, behind one switch, and the app says whether that key exists. The edition and the matching provider have no such option: their keys only ever come from the browser.

## Solution

Let the deployment carry its own key for the edition provider and for the matching provider, with the provider, the address and the model that key belongs to. A request that brings no key of its own uses the deployment's, and one switch decides whether the deployment's keys may be spent at all.

A key entered on the device still wins. The deployment's keys are never sent to the browser and never reach a backup.

## User Stories

1. As a reader, I want to open the app on a fresh device and build the edition without typing a key, when the deployment has one.
2. As a reader, I want my own key to win when I enter one, so a shared deployment never changes what I use.
3. As a reader, I want Settings to say the edition is using the server's key, so I know whose allowance is spent.
4. As a reader, I want to test my own key in Settings, as I do today.
5. As the owner, I want the keys set on the deployment only, never in the repository and never in a backup.
6. As the owner, I want one switch that decides whether the deployment's keys may be spent at all.
7. As the owner, I want a start of the app to spend nothing, so the first build shows a broken key instead of every start.

## Implementation Decisions

- The deployment names its edition provider with a provider, an address, a model and a key. The matching provider gets the same four. The names follow the existing environment names for the discovery key.
- One switch, the existing `ALLOW_SERVER_KEY`, decides whether either key may be spent. Unset, nothing is spent and the app behaves as it does today.
- The reader's key always wins. The deployment's key is a fallback for a request that brings none, never a stand-in.
- The existing discovery key stays as it is: that route is public, and the app only says whether it exists.
- No key on the deployment ever reaches the browser. The app asks a status route which server keys exist, never what they hold.
- A backup never carries a key, as today. The deployment's keys are outside it, in the deployment's own environment.
- The app reads the deployment's keys once at start. Nothing tests them at start, since a test call would spend an allowance on every start.
- Settings says which key an edition is using, and the test button tests the reader's own key. A reader with no key still sees the test button's refusal, which already says whose key is missing.

## Testing Decisions

- Seam: one module that answers which key a request may spend, given the reader's key, the deployment's key and the switch. It catches a shared deployment being spent for a reader who brought a key, and a key spent with the switch off. It misses transport and which provider the request reached.
- Seam: one module that reads the deployment's keys from the environment. It catches a half-set provider, such as a key with no address, and a provider it does not know. It misses a key that the provider itself rejects.
- Both are node tests beside the existing ones for the key rules.
- The routes that use the module are checked by hand: a fresh browser with the switch on builds an edition, with it off the app says whose key is missing.
- Typecheck and the existing suite run for regressions.

## Out of Scope

- Rotating or revoking a key, and per-provider spending limits.
- The discovery key and the GitHub token.
- Encrypted storage, a key vault, or a sign-in that issues keys.
- Telling the provider which deployment spends its key.
- A test at start-up, or a background check of the deployment's keys.

## Further Notes

- The keys belong to the deployment, so they are documented beside the existing environment names and kept out of the repository.
- Branch: `feat/server-keys`. No push or pull request unless requested.
