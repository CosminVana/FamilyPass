using Cortex.Mediator.Queries;
using FluentValidation;
using FluentValidation.Results;

namespace VanaCosmin.Family.Application.Mediator.RequestBehaviors;

public class QueryValidationBehavior<TRequest, TResponse>(IEnumerable<IValidator<TRequest>> validators) : IQueryPipelineBehavior<TRequest, TResponse> where TRequest : IQuery<TResponse>
{
    private readonly IEnumerable<IValidator<TRequest>> _validators = validators;

    private List<ValidationFailure> GetValidationErrors(ValidationContext<TRequest> context) => [.. _validators
        .Select(v => v.Validate(context))
        .SelectMany(result => result.Errors)
        .Where(f => f != null)];

    public Task<TResponse> Handle(TRequest query, QueryHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        ValidationContext<TRequest> context = new(query);
        var failures = GetValidationErrors(context);

        return failures.Count != 0 ? throw new ValidationException(failures) : next();
    }
}