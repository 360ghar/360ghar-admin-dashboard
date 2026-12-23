# Tours v2 review and credits

## Scope

Use the backend schema in `openapi/openapi.json`. Keep private media out of Redux, navigation history and persistent storage. The backend checks authorization and the review revision.

## Work and acceptance

1. Generate the types and synchronize the job names, CPU and GPU queue labels and ledger models with the backend. Job listings cover all users by default. Bind their cursor to the full filter set, including a selected user when present. Bind credit and ledger requests to the selected user.
2. Give each credit summary the sequence number of the read that produced it. Stamp a successful entitlement response before the invalidation fetch starts. A delayed response from a read that began during the write must not clear the saved grant. A successful later read takes precedence even during the next refresh.
3. Request a protected preview in the authenticated admin session. Restrict authenticated media requests to this tour's API path. Clean up temporary URLs, network requests and renderers when the item closes. Load self-contained GLB or splat models only when needed.
4. Require the admin to inspect every original, alternate image, floor plan, projected layout and world. A failed image or failed renderer cannot count. Clear the checklist after a review revision, session or request changes. Include the reviewed revision in the decision. If publication changed, refresh the queue and start again.
5. Run the tour tests and full unit suite, both type checks, lint and build. Check access with two roles against a local API before enabling a production queue. Confirm that the private API is the only media source and that the origin is locked.
