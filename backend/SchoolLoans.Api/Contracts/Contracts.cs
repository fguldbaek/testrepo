namespace SchoolLoans.Api.Contracts;

public record BookDto(Guid Id, string CopyNumber, string Title, string Author);
public record BorrowerDto(Guid Id, string StudentNumber, string Name);
public record LoanDto(Guid Id, Guid BookId, Guid BorrowerId,
    DateTimeOffset BorrowedAt, DateTimeOffset? ReturnedAt);
public record CreateBookRequest(string CopyNumber, string Title, string Author);
public record CreateBorrowerRequest(string StudentNumber, string Name);
public record CreateLoanRequest(Guid BookId, Guid BorrowerId);
public record ApiError(string Code, string Message);
