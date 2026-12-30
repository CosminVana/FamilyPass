using Cortex.Mediator.DependencyInjection;
using FluentValidation;
using Serilog;
using VanaCosmin.Family.Api.Filters;
using VanaCosmin.Family.Api.Initialization;
using VanaCosmin.Family.Api.Logging;
using VanaCosmin.Family.Api.Middleware;
using VanaCosmin.Family.Api.Services;
using VanaCosmin.Family.Application.Bootstrap;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Infrastructure.Bootstrap;
using VanaCosmin.Family.Persistence.Bootstrap;

var builder = WebApplication.CreateBuilder(args);
ProductionSettings.Validate(builder.Environment, builder.Configuration);

builder.ConfigureSerilog();
builder.ConfigureDbContext();
builder.ConfigureCors();
builder.ConfigureSwagger();
builder.ConfigureIdentity();
builder.ConfigureServerKey();
builder.ConfigureEmailAndAudit();
builder.ConfigureRequestLimits();
builder.ConfigureRateLimiting();
builder.ConfigureItems();
builder.ConfigureHealthChecks();

builder.Services.AddHsts(options =>
{
    options.MaxAge = TimeSpan.FromDays(365);
    options.IncludeSubDomains = true;
});

builder.Services.AddCortexMediator([typeof(CommandResponse)]);
builder.Services.AddValidatorsFromAssembly(typeof(CommandResponse).Assembly);
builder.Services.AddHttpContextAccessor();
builder.Services.AddControllers(options => options.Filters.Add<GlobalRequestExceptionFilterAttribute>());

builder.Services.RegisterApplicationServices();
builder.Services.RegisterInfrastructureServices();
builder.Services.RegisterPersistenceServices();

builder.Services.AddScoped<ICurrentUserService, CurrentUserService>();
builder.Services.AddScoped<IRequestInfoService, RequestInfoService>();
builder.Services.AddScoped<IAuthKeyAccessor, AuthKeyAccessor>();
builder.Services.AddSingleton(TimeProvider.System);

var app = builder.Build();

app.UseMiddleware<CorrelationIdMiddleware>();
app.UseMiddleware<SecurityHeadersMiddleware>();
if (!app.Environment.IsDevelopment())
    app.UseHsts();

app.UseSerilogRequestLogging(options => RequestLogging.Configure(options, app.Services));

app.UseHttpsRedirection();
app.UseCors(CorsInitialization.CorsPolicyName);

if (ProductionSettings.SwaggerEnabled(app.Environment))
{
    app.UseSwagger();
    app.UseSwaggerUI(c => c.SwaggerEndpoint("/swagger/v1/swagger.json", "Main API v1"));
}

app.UseRouting();
app.UseMiddleware<RequestSizeLimitMiddleware>();
app.UseAuthentication();
app.UseMiddleware<AuthRequestBodyMiddleware>();
app.UseRateLimiter();
app.UseAuthorization();
app.UseMiddleware<LargeRequestMiddleware>();
app.UseMiddleware<PasswordHashingQueueMiddleware>();

app.MapControllers();
app.MapHealth();
app.MapSettingChecks();

await app.RunAsync();

public partial class Program;