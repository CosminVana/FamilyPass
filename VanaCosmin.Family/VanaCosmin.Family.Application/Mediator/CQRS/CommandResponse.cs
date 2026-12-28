using FluentValidation.Results;
using System.Diagnostics.CodeAnalysis;

namespace VanaCosmin.Family.Application.Mediator.CQRS;

public class CommandResponse
{
    [MemberNotNullWhen(false, nameof(Errors))]
    public bool IsValid { get; protected set; }
    public IDictionary<string, string[]>? Errors { get; protected set; }

    protected CommandResponse() { }

    public static CommandResponse Ok() => new() { IsValid = true };

    public static CommandResponse Failed(string[] errors) => new() { IsValid = false, Errors = ToErrorDictionary(errors) };

    public static CommandResponse Failed(string error) => new() { IsValid = false, Errors = ToErrorDictionary(error) };

    public static CommandResponse Failed(IEnumerable<ValidationFailure> errors) => new() { IsValid = false, Errors = ToErrorDictionary(errors) };

    public static CommandResponse Failed(IDictionary<string, string[]> errors) => new() { IsValid = false, Errors = errors };

    protected static IDictionary<string, string[]> ToErrorDictionary(string[] errors) =>
        new Dictionary<string, string[]> { { "", errors } };

    protected static IDictionary<string, string[]> ToErrorDictionary(string error) =>
        new Dictionary<string, string[]> { { "", [error] } };

    protected static IDictionary<string, string[]> ToErrorDictionary(IEnumerable<ValidationFailure> errors) =>
        errors.ToLookup(e => e.PropertyName, e => e.ErrorMessage).ToDictionary(e => e.Key, e => e.ToArray());
}

public class CommandResponse<T> : CommandResponse
{
    public T? Result { get; private set; }

    public static CommandResponse<T> Ok(T result) => new() { IsValid = true, Result = result };

    public new static CommandResponse<T> Failed(string[] errors) => new() { IsValid = false, Errors = ToErrorDictionary(errors) };

    public new static CommandResponse<T> Failed(string error) => new() { IsValid = false, Errors = ToErrorDictionary(error) };

    public new static CommandResponse<T> Failed(IEnumerable<ValidationFailure> errors) => new() { IsValid = false, Errors = ToErrorDictionary(errors) };

    public static CommandResponse<T> Failed(IEnumerable<ValidationFailure> errors, T result) =>
        new() { IsValid = false, Errors = ToErrorDictionary(errors), Result = result };

    public static CommandResponse<ExceptionDetail> Failed(Exception exception, bool includeDetails, string? correlationId = null) =>
        new()
        {
            IsValid = false,
            Errors = ToErrorDictionary(correlationId is null
                ? "An unexpected error occurred."
                : $"An unexpected error occurred. Reference: {correlationId}"),
            Result = includeDetails ? new ExceptionDetail(exception.GetType().Name, exception.StackTrace, exception.ToString()) : null
        };
}

public record ExceptionDetail(string ExceptionType, string? StackTrace, string exceptionFullMessage);