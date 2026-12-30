using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Infrastructure.Services;
using VanaCosmin.Family.Persistence;

namespace VanaCosmin.Family.Api.Initialization;

public static class IdentityInitializer
{
    public static void ConfigureIdentity(this WebApplicationBuilder builder)
    {
        var jwtConfig = new JwtConfig(builder.Configuration);
        jwtConfig.Validate();
        builder.Services.AddSingleton(jwtConfig);

        var passwordHashingConfig = new PasswordHashingConfig(builder.Configuration);
        passwordHashingConfig.Validate();
        passwordHashingConfig.ValidateAgainstMemory(GC.GetGCMemoryInfo().TotalAvailableMemoryBytes);
        builder.Services.AddSingleton(passwordHashingConfig);

        var breachedPasswordConfig = new BreachedPasswordConfig(builder.Configuration);
        builder.Services.AddSingleton(breachedPasswordConfig);
        builder.Services.AddHttpClient(BreachedPasswordCheck.HttpClientName, client =>
        {
            client.BaseAddress = new Uri(breachedPasswordConfig.ApiBaseUrl);
            client.Timeout = TimeSpan.FromSeconds(breachedPasswordConfig.TimeoutSeconds);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("FamilyVault-PasswordCheck");
        });

        var registrationConfig = new RegistrationConfig(builder.Configuration);
        registrationConfig.Validate(ProductionSettings.IsLocal(builder.Environment));
        builder.Services.AddSingleton(registrationConfig);

        builder.Services.AddSingleton<IPasswordHasher<ApplicationUser>, Argon2PasswordHasher<ApplicationUser>>();

        builder.Services.AddIdentity<ApplicationUser, Role>(IdentityPolicy.Configure)
            .AddEntityFrameworkStores<ApplicationDbContext>()
            .AddDefaultTokenProviders()
            .AddTokenProvider<PasswordResetTokenProvider>(PasswordResetTokenProvider.ProviderName)
            .AddPasswordValidator<PwnedPasswordValidator<ApplicationUser>>();

        builder.Services.AddAuthentication(opt =>
        {
            opt.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
            opt.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
        })
        .AddJwtBearer(opt =>
        {
            opt.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidateAudience = true,
                ValidateLifetime = true,
                ValidateIssuerSigningKey = true,
                ValidIssuer = jwtConfig.Issuer,
                ValidAudience = jwtConfig.Audience,
                IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtConfig.Secret)),
                ClockSkew = TimeSpan.FromSeconds(30)
            };
            opt.Events = new JwtBearerEvents { OnTokenValidated = RejectSignedOutSessionsAsync };
        });
    }

    private static async Task RejectSignedOutSessionsAsync(TokenValidatedContext context)
    {
        var principal = context.Principal;
        var sessionId = principal is null ? null : TokenService.GetSessionId(principal);
        if (sessionId is null || !Guid.TryParse(principal!.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
        {
            context.Fail("The access token has no session.");
            return;
        }

        var sessions = context.HttpContext.RequestServices.GetRequiredService<SessionValidator>();
        if (!await sessions.IsActiveAsync(userId, sessionId.Value, context.HttpContext.RequestAborted))
            context.Fail("The session was signed out.");
    }
}