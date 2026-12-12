export interface BookDto {
  id: string;
  copyNumber: string;
  title: string;
  author: string;
}

export interface BorrowerDto {
  id: string;
  studentNumber: string;
  name: string;
}

export interface LoanDto {
  id: string;
  bookId: string;
  borrowerId: string;
  borrowedAt: string;
  returnedAt: string | null;
}

export interface ApiError {
  code: string;
  message: string;
}

export interface CreateBookRequest {
  copyNumber: string;
  title: string;
  author: string;
}

export interface CreateBorrowerRequest {
  studentNumber: string;
  name: string;
}

export interface CreateLoanRequest {
  bookId: string;
  borrowerId: string;
}
