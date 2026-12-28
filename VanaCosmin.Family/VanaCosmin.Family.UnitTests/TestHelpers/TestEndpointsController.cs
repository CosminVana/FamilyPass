using Cortex.Mediator;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

[ApiController]
[Route("test-endpoints")]
public class TestEndpointsController(IMediator mediator) : ControllerBase
{
    public const string ExceptionDetail = "internal-detail-that-must-not-leak";

    [HttpGet("throw")]
    public IActionResult Throw() => throw new InvalidOperationException(ExceptionDetail);

    [HttpGet("ok")]
    public IActionResult Ok200() => Ok(new { ok = true });

    [Authorize]
    [HttpPost("change")]
    public async Task<IActionResult> Change() => Ok(await mediator.SendAsync(new TestStateChangingCommand()));

    [Authorize]
    [HttpPost("change-step-up")]
    public async Task<IActionResult> ChangeStepUp() => Ok(await mediator.SendAsync(new TestStepUpCommand()));

    [Authorize]
    [HttpPost("change-exempt")]
    public async Task<IActionResult> ChangeExempt() => Ok(await mediator.SendAsync(new TestExemptCommand()));
}