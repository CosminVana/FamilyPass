using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Commands.ReportActivity;

[SendsEmail(EmailKind.Notification)]
public class ReportActivityCommand : BaseCommand<CommandResponse>
{
    public const string FingerprintMismatch = "fingerprintMismatch";

    public const string Export = "export";

    public static readonly IReadOnlySet<string> ExportFormats = new HashSet<string>(StringComparer.Ordinal) { "encryptedJson", "json", "csv" };

    public const int MaxCount = 1_000_000;

    public static readonly IReadOnlyDictionary<string, AuditAction> AllowedActions = new Dictionary<string, AuditAction>(StringComparer.Ordinal)
    {
        [FingerprintMismatch] = AuditAction.FingerprintMismatch,
        [Export] = AuditAction.ItemsExported,
    };

    public string Action { get; set; } = string.Empty;

    public Guid? TargetUserId { get; set; }

    public string? Format { get; set; }

    public int? Count { get; set; }

    public int? VaultCount { get; set; }
}

public class ReportActivityCommandValidator : AbstractValidator<ReportActivityCommand>
{
    public ReportActivityCommandValidator()
    {
        RuleFor(e => e.Action)
            .Must(action => action is not null && ReportActivityCommand.AllowedActions.ContainsKey(action))
            .WithMessage("This activity can't be reported.");

        When(e => e.Action == ReportActivityCommand.FingerprintMismatch, () =>
        {
            RuleFor(e => e.TargetUserId).NotNull().NotEqual(Guid.Empty);
        });

        When(e => e.Action == ReportActivityCommand.Export, () =>
        {
            RuleFor(e => e.TargetUserId).Null();
            RuleFor(e => e.Format)
                .Must(format => format is not null && ReportActivityCommand.ExportFormats.Contains(format))
                .WithMessage("Unknown export format.");
            RuleFor(e => e.Count).NotNull().InclusiveBetween(0, ReportActivityCommand.MaxCount);
            RuleFor(e => e.VaultCount).NotNull().InclusiveBetween(1, ReportActivityCommand.MaxCount);
        });
    }
}