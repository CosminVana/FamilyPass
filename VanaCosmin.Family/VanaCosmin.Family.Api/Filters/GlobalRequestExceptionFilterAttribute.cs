using FluentValidation;
using FluentValidation.Results;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using System.Globalization;
using System.Net;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Api.Filters;

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
class GlobalRequestExceptionFilterAttribute(
    ILogger<GlobalRequestExceptionFilterAttribute> logger,
    IWebHostEnvironment environment) : ExceptionFilterAttribute
{
    public override void OnException(ExceptionContext context)
    {
        context.HttpContext.Response.ContentType = "application/json";

        switch (context.Exception)
        {
            case ValidationException validationException:
                context.HttpContext.Response.StatusCode = (int)HttpStatusCode.BadRequest;
                context.Result = new JsonResult(CommandResponse.Failed(validationException.Errors));
                break;

            case UnauthorizedAccessException unauthorizedException:
                logger.LogWarning(unauthorizedException, "{Message}", unauthorizedException.Message);
                context.HttpContext.Response.StatusCode = (int)HttpStatusCode.Unauthorized;
                context.Result = new JsonResult(CommandResponse.Failed(unauthorizedException.Message));
                break;

            case AuthKeyException:
                context.HttpContext.Response.StatusCode = (int)HttpStatusCode.Forbidden;
                context.Result = new JsonResult(CommandResponse.Failed([new ValidationFailure(AuthKeyException.ErrorKey, AuthKeyException.DefaultMessage)]));
                break;

            case ForbiddenException:
                context.HttpContext.Response.StatusCode = (int)HttpStatusCode.Forbidden;
                context.Result = new JsonResult(CommandResponse.Failed([new ValidationFailure(ForbiddenException.ErrorKey, ForbiddenException.DefaultMessage)]));
                break;

            case TooManyRequestsException tooManyRequests:
                context.HttpContext.Response.StatusCode = (int)HttpStatusCode.TooManyRequests;
                context.HttpContext.Response.Headers.RetryAfter =
                    Math.Max(1, (int)Math.Ceiling(tooManyRequests.RetryAfter.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
                context.Result = new JsonResult(CommandResponse.Failed(TooManyRequestsException.DefaultMessage));
                break;

            case StepUpRequiredException:
                context.HttpContext.Response.StatusCode = (int)HttpStatusCode.Forbidden;
                context.Result = new JsonResult(CommandResponse.Failed([new ValidationFailure(StepUpRequiredException.ErrorKey, StepUpRequiredException.DefaultMessage)]));
                break;

            default:
                logger.LogError(context.Exception, "Unhandled exception (reference {CorrelationId}): {Message}", context.HttpContext.TraceIdentifier, context.Exception.Message);
                context.HttpContext.Response.StatusCode = (int)HttpStatusCode.InternalServerError;
                context.Result = new JsonResult(
                    CommandResponse<ExceptionDetail>.Failed(context.Exception, environment.IsDevelopment(), context.HttpContext.TraceIdentifier));
                break;
        }

        context.ExceptionHandled = true;
    }
}