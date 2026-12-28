using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Api.Filters;

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class RequireRequestedWithHeaderAttribute : ActionFilterAttribute
{
    public const string HeaderName = "X-Requested-With";
    public const string HeaderValue = "XMLHttpRequest";

    public override void OnActionExecuting(ActionExecutingContext context)
    {
        if (!string.Equals(context.HttpContext.Request.Headers[HeaderName], HeaderValue, StringComparison.Ordinal))
            context.Result = new BadRequestObjectResult(CommandResponse.Failed($"The {HeaderName}: {HeaderValue} header is required."));
    }
}