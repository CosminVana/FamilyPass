using Cortex.Mediator.Commands;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Serilog.Core;
using System.Collections.Concurrent;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Infrastructure.BackgroundJobs;
using VanaCosmin.Family.Infrastructure.Services.Email;
using VanaCosmin.Family.Persistence;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public sealed class ApiFactory : WebApplicationFactory<Program>
{
    private readonly SqliteConnection _connection = new("DataSource=:memory:");
    private readonly string _emailFolder = Path.Combine(Path.GetTempPath(), $"api-tests-{Guid.NewGuid():N}");

    private readonly Dictionary<string, string?> _settings = new()
    {
        ["ConnectionStrings:ApplicationDbContext"] = "Server=unused-in-tests",
        ["JwtConfig:Secret"] = "integration-test-secret-integration-test-secret",
        ["ServerKeyConfig:Key"] = TestConfigs.ServerKey().Key,
        ["JwtConfig:Issuer"] = "https://tests.local",
        ["JwtConfig:Audience"] = "https://tests.local",
        ["CorsConfig:AllowedOrigins:0"] = "https://app.example.test",
        ["FrontendConfig:BaseUrl"] = "https://app.example.test",
        ["EmailConfig:DeliveryMethod"] = "PickupDirectory",
        ["EmailConfig:SenderAddress"] = "no-reply@tests.local",
        ["BreachedPasswordConfig:Enabled"] = "false",
        ["RegistrationConfig:AutoConfirmEmail"] = "true",
        ["PasswordHashingConfig:MemoryKiB"] = "19456",
        ["PasswordHashingConfig:Iterations"] = "2",
        ["LoggingConfig:WriteToDatabase"] = "false",
    };

    public CollectingLogSink Logs { get; } = new();

    public ConcurrentQueue<EmailMessage> SentEmails { get; } = new();

    public string PickupDirectory => _emailFolder;

    public int SentEmailCount => Directory.Exists(_emailFolder) ? Directory.GetFiles(_emailFolder, "*.eml").Length : 0;

    public ApiFactory WithSetting(string key, string? value)
    {
        _settings[key] = value;
        return this;
    }

    public HttpClient CreateHttpsClient(string host = "localhost") =>
        CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri($"https://{host}"), AllowAutoRedirect = false });

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        _settings["EmailConfig:PickupDirectory"] = _emailFolder;
        foreach (var (key, value) in _settings)
            builder.UseSetting(key, value);

        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<DbContextOptions<ApplicationDbContext>>();
            services.RemoveAll(typeof(IDbContextOptionsConfiguration<ApplicationDbContext>));
            _connection.Open();
            services.AddDbContext<ApplicationDbContext>(options => options.UseSqliteForTests(_connection));

            var maintenance = services.Single(d => d.ImplementationType == typeof(MaintenanceHostedService));
            services.Remove(maintenance);
            services.Remove(services.Single(d => d.ImplementationType == typeof(VaultAccessExpiryHostedService)));

            services.RemoveAll<IEmailTransport>();
            services.AddSingleton<PickupDirectoryEmailService>();
            services.AddSingleton<IEmailTransport>(provider =>
                new RecordingEmailTransport(provider.GetRequiredService<PickupDirectoryEmailService>(), SentEmails));
            services.RemoveAll<IEmailOutbox>();
            services.AddSingleton<IEmailOutbox, ImmediateEmailOutbox>();

            services.AddSingleton<ILogEventSink>(Logs);
            services.AddTransient<ICommandHandler<TestStateChangingCommand, CommandResponse>, TestStateChangingCommandHandler>();
            services.AddTransient<ICommandHandler<TestExemptCommand, CommandResponse>, TestExemptCommandHandler>();
            services.AddTransient<ICommandHandler<TestStepUpCommand, CommandResponse>, TestStepUpCommandHandler>();
            services.AddControllers().AddApplicationPart(typeof(ApiFactory).Assembly);
        });
    }

    protected override IHost CreateHost(IHostBuilder builder)
    {
        var host = base.CreateHost(builder);
        using var scope = host.Services.CreateScope();
        scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().Database.EnsureCreated();
        return host;
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (!disposing)
            return;

        _connection.Dispose();
        if (Directory.Exists(_emailFolder))
            Directory.Delete(_emailFolder, recursive: true);
    }
}