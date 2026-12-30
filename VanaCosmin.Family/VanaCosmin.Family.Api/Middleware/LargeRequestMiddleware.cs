using Cortex.Mediator;
using FluentValidation.Results;
using VanaCosmin.Family.Application.Authentication.Commands.CheckAuthKey;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Middleware;

public class LargeRequestMiddleware(RequestDelegate next, RequestLimitsConfig config)
{
    public async Task InvokeAsync(HttpContext context, IMediator mediator)
    {
        if (!RequestSizeLimitMiddleware.IsLarge(context, config))
        {
            await next(context);
            return;
        }

        if (!await HasAuthKeyAsync(context, mediator))
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            await context.Response.WriteAsJsonAsync(
                CommandResponse.Failed([new ValidationFailure(AuthKeyException.ErrorKey, AuthKeyException.DefaultMessage)]), context.RequestAborted);
            return;
        }

        using var timeLimit = new CancellationTokenSource(TimeSpan.FromSeconds(config.LargeRequestSeconds));
        await using var abortion = timeLimit.Token.Register(context.Abort);
        await next(context);
    }

    private static async Task<bool> HasAuthKeyAsync(HttpContext context, IMediator mediator)
    {
        try
        {
            await mediator.SendAsync(new CheckAuthKeyCommand(), context.RequestAborted);
            return true;
        }
        catch (AuthKeyException)
        {
            return false;
        }
    }
}