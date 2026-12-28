using Cortex.Mediator;
using Microsoft.AspNetCore.Mvc;

namespace VanaCosmin.Family.Api.Controllers.Base;

public abstract class BaseController : ControllerBase
{
    private IMediator? _mediator;

    protected IMediator Mediator => _mediator ??= HttpContext.RequestServices.GetRequiredService<IMediator>();
}