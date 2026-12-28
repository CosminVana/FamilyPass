using Cortex.Mediator.Commands;
using FluentValidation;
using FluentValidation.Results;

namespace VanaCosmin.Family.Application.Mediator.RequestBehaviors;

public class CommandValidationBehavior<TRequest, TResponse>(IEnumerable<IValidator<TRequest>> validators) : ICommandPipelineBehavior<TRequest, TResponse> where TRequest : ICommand<TResponse>
{
    private readonly IEnumerable<IValidator<TRequest>> _validators = validators;

    private List<ValidationFailure> GetValidationErrors(ValidationContext<TRequest> context) => [.. _validators
        .Select(v => v.Validate(context))
        .SelectMany(result => result.Errors)
        .Where(f => f != null)];

    public Task<TResponse> Handle(TRequest command, CommandHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        ValidationContext<TRequest> context = new(command);
        var failures = GetValidationErrors(context);

        return failures.Count != 0 ? throw new ValidationException(failures) : next();
    }
}