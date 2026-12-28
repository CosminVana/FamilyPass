using FluentValidation;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Commands.UpdatePreferences;

public class UpdatePreferencesCommand : BaseCommand<CommandResponse<UserPreferencesDto>>
{
    public UserPreferencesDto Preferences { get; set; } = new();
}

public class UpdatePreferencesCommandValidator : AbstractValidator<UpdatePreferencesCommand>
{
    public UpdatePreferencesCommandValidator()
    {
        RuleFor(e => e.Preferences).NotNull();
        RuleFor(e => e.Preferences.AutoLockMinutes)
            .InclusiveBetween(UserPreferences.MinAutoLockMinutes, UserPreferences.MaxAutoLockMinutes)
            .When(e => e.Preferences is not null);
        RuleFor(e => e.Preferences.ClipboardClearSeconds)
            .InclusiveBetween(UserPreferences.MinClipboardClearSeconds, UserPreferences.MaxClipboardClearSeconds)
            .When(e => e.Preferences is not null);
    }
}