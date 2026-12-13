namespace SchoolLoans.Api.Contracts;

public sealed record Book(Guid Id, string CopyNumber, string Title, string Author);
public sealed record Borrower(Guid Id, string StudentNumber, string Name);
public sealed record Loan(Guid Id, Guid BookId, Guid BorrowerId, DateTimeOffset BorrowedAt, DateTimeOffset? ReturnedAt);
public sealed record CreateBookRequest(string? CopyNumber, string? Title, string? Author);
public sealed record CreateBorrowerRequest(string? StudentNumber, string? Name);
public sealed record CreateLoanRequest(Guid BookId, Guid BorrowerId);
public sealed record ApiError(string Code, string Message);
