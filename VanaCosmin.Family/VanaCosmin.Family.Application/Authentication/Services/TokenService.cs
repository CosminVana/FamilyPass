using Microsoft.IdentityModel.Tokens;
using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Services;

public class TokenService(JwtConfig jwtConfig, TimeProvider timeProvider)
{
    public const string SessionIdClaimType = JwtRegisteredClaimNames.Sid;

    public const string SecurityStampClaimType = "AspNet.Identity.SecurityStamp";

    public const string StepUpClaimType = "step_up_at";

    public static DateTime? GetStepUpAt(ClaimsPrincipal principal) =>
        long.TryParse(principal.FindFirstValue(StepUpClaimType), NumberStyles.None, CultureInfo.InvariantCulture, out var seconds)
        && seconds is >= 0 and <= 253402300799
            ? DateTimeOffset.FromUnixTimeSeconds(seconds).UtcDateTime
            : null;

    public static Guid? GetSessionId(ClaimsPrincipal principal) =>
        Guid.TryParse(principal.FindFirstValue(SessionIdClaimType) ?? principal.FindFirstValue(ClaimTypes.Sid), out var sessionId)
            ? sessionId
            : null;

    public TokenDto GenerateTokenResponse(ApplicationUser applicationUser, IList<string> roles, Guid sessionId, DateTime? stepUpAt = null) => new()
    {
        AccessToken = GenerateAccessToken(applicationUser, roles, sessionId, stepUpAt),
        ExpiresIn = jwtConfig.ExpiresIn * 60,
        TokenType = "Bearer",
    };

    public string GenerateAccessToken(ApplicationUser applicationUser, IList<string> roles, Guid sessionId, DateTime? stepUpAt = null)
    {
        var signingCredentials = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtConfig.Secret)), SecurityAlgorithms.HmacSha256);

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var claims = GetClaims(applicationUser, roles, sessionId);
        if (stepUpAt is { } at)
            claims.Add(new Claim(StepUpClaimType, new DateTimeOffset(DateTime.SpecifyKind(at, DateTimeKind.Utc)).ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture), ClaimValueTypes.Integer64));

        var token = new JwtSecurityToken(
            issuer: jwtConfig.Issuer,
            audience: jwtConfig.Audience,
            claims: claims,
            notBefore: now,
            expires: now.AddMinutes(jwtConfig.ExpiresIn),
            signingCredentials: signingCredentials);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    private static List<Claim> GetClaims(ApplicationUser user, IList<string> roles, Guid sessionId)
    {
        List<Claim> claims =
        [
            new Claim(ClaimTypes.Name, user.UserName ?? throw new InvalidOperationException($"User {user.Id} has no user name.")),
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(SessionIdClaimType, sessionId.ToString()),
            new Claim(SecurityStampClaimType, user.SecurityStamp ?? string.Empty),
        ];

        claims.AddRange(roles.Select(role => new Claim(ClaimTypes.Role, role)));

        return claims;
    }
}