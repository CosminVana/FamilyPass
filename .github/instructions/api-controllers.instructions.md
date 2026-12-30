---
applyTo: "**/*Controller*.cs"
---

# REST API & Controller Conventions

## Controller Conventions

Controllers inherit from `BaseController` and use Cortex.Mediator. Use `Mediator.SendAsync()` for commands and `Mediator.QueryAsync()` for queries.

## HTTP Methods

- `GET` — Retrieve resources (no request body)
- `POST` — Create new resources
- `PUT` — Full update of existing resources
- `PATCH` — Partial update of existing resources
- `DELETE` — Remove resources

## URL Naming Conventions

- Use **plural nouns** for resource names: `/products`, `/users`, `/orders`
- Use **kebab-case** for multi-word resources: `/order-items`, `/user-profiles`
- Use **path parameters** for resource identifiers: `/products/{id}`
- Use **query parameters** for filtering, sorting, pagination: `/products?category=electronics&sort=price`
- Avoid verbs in URLs (use HTTP methods instead)

## Response Status Codes

- `200 OK` — Successful GET, PUT, PATCH
- `201 Created` — Successful POST (include Location header)
- `204 No Content` — Successful DELETE
- `400 Bad Request` — Validation errors
- `401 Unauthorized` — Authentication required
- `403 Forbidden` — Insufficient permissions
- `404 Not Found` — Resource not found
- `409 Conflict` — Resource conflict (e.g., duplicate)

## Response Handling Conventions

- **Null responses** → Return `404 Not Found`
- **Empty collections** → Return `200 OK` with empty array (not 404)
- **Commands with `IsValid = true`** → Return success with `response.Result`
- **Commands with `IsValid = false`** → Return `400 Bad Request` with `response`
- **Command handlers return `null`** when entity or parent entity not found → Controller returns `404 Not Found`
- **Use DTOs for input/output** — Controllers receive DTOs, map to commands internally when needed

## Example RESTful Controller

```csharp
[Route("[controller]")]
public class ProductsController : BaseController
{
    [HttpGet]
    [ProducesResponseType(typeof(CollectionResponse<ProductDto>), (int)HttpStatusCode.OK)]
    public async Task<IActionResult> GetAll([FromQuery] CollectionRequest<GetProductsFilter> request)
    {
        var result = await Mediator.QueryAsync(new GetProductsQuery { Request = request });
        return Ok(result); // Returns empty collection if no results, not 404
    }

    [HttpGet("{id:guid}")]
    [ProducesResponseType(typeof(ProductDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetById(Guid id)
    {
        var result = await Mediator.QueryAsync(new GetProductQuery { Id = id });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpPost]
    [ProducesResponseType(typeof(ProductDto), (int)HttpStatusCode.Created)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    public async Task<IActionResult> Create([FromBody] ProductDto dto)
    {
        var response = await Mediator.SendAsync(new CreateProductCommand { ProductDto = dto });
        return response.IsValid
            ? CreatedAtAction(nameof(GetById), new { id = response.Result.Id }, response.Result)
            : BadRequest(response);
    }

    [HttpPut("{id:guid}")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> Update(Guid id, [FromBody] ProductDto dto)
    {
        var response = await Mediator.SendAsync(new UpdateProductCommand { Id = id, ProductDto = dto });
        if (response == null) return NotFound();
        return response.IsValid ? NoContent() : BadRequest(response);
    }

    [HttpDelete("{id:guid}")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> Delete(Guid id)
    {
        var response = await Mediator.SendAsync(new DeleteProductCommand { Id = id });
        if (response == null) return NotFound();
        return response.IsValid ? NoContent() : BadRequest(response);
    }
}
```

## Exception Handling

Exceptions are handled globally by `GlobalRequestExceptionFilterAttribute`:
- `ValidationException` → 400 Bad Request
- `UnauthorizedAccessException` → 401 Unauthorized
- `ForbiddenException` (a vault member without the needed permission; non-members get a handler result of `null` → 404) → 403 Forbidden
- Other exceptions → 500 Internal Server Error with a generic message quoting the correlation ID (`Reference: …`, same as the `X-Correlation-Id` response header and the `CorrelationId` log property). Details only in Development.

## Security pipeline (applies to every endpoint automatically)

- **Headers:** `SecurityHeadersMiddleware` adds a CSP that allows nothing, `Cache-Control: no-store`, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`; HSTS outside Development. Nothing to do per endpoint.
- **Rate limiting:** the global limiter applies `auth` (credential endpoints under `/auth`, per IP + per email) and `default` (everything else, per user or IP). User lookup by email must add `[EnableRateLimiting(RateLimitingInitialization.LookupPolicy)]`. A new unauthenticated credential endpoint must live under `/auth` so it gets the `auth` policy.
- **Password hashing:** an action whose handler checks or sets a login password carries `[HashesPassword]`, so it waits in the hashing queue (429 when full). `HashesPasswordCoverageTests` pins the list.
- **`/auth` bodies:** `AuthRequestBodyMiddleware` accepts only `application/json`, 16 KiB (registration 192 KiB) and one unambiguous `email`.
- **Request size:** 256 KiB by default (`RequestLimitsConfig`). An endpoint that needs more (e.g. vault rotation) declares `[RequestSizeLimit(bytes)]`.
- **Large requests:** nothing to do per endpoint. A signed-in request that may be over 1 MiB gets one of a few places in the rate limiter, and `LargeRequestMiddleware` checks its auth key before the body is read. Don't raise a size limit above 1 MiB for a command that is `[AuthKeyExempt]`.
- **Logging:** never log request/response bodies, tokens, keys, ciphertext or credentials. Request logging only records allow-listed headers (`Logging/RequestLogging.cs`); `SensitiveDataRedactionEnricher` redacts properties named like password/token/key/cookie/authorization/secret/ciphertext/payload, so don't name ordinary log properties that way.
- **Cookie-authenticated endpoints** (only `/auth/refresh` and `/auth/logout`) require `[RequireRequestedWithHeader]`. `/auth/login` also reads and renews the `fv_device` cookie, which only decides whether a sign-in is announced as a new device.
- **Signed-out sessions:** the JWT bearer `OnTokenValidated` hook refuses an access token whose session (`sid`) no longer has an active refresh token (`SessionValidator`, cached ≤ 1 minute). A command that ends sessions calls `SessionValidator.Forget(…)` after saving so the change applies at once, and `KnownDevices` to forget their devices if somebody else than the device itself ended them.
- **Auth key:** state-changing endpoints need no code: the command pipeline requires `X-Auth-Key` for every command unless it is `[AuthKeyExempt]` (see `cqrs-mediator.instructions.md`). The header is never logged and a missing or wrong key is a 403 with the `AuthKey` error key.
