"""Errors shared by the API and its service integrations."""


class APIError(Exception):
    """An expected API or integration error with an HTTP status code."""

    def __init__(self, message: str, status_code: int = 500) -> None:
        super().__init__(message)
        self.status_code = status_code


class ValidationError(APIError):
    def __init__(self, message: str) -> None:
        super().__init__(message, 400)


class NotFoundError(APIError):
    def __init__(self, message: str) -> None:
        super().__init__(message, 404)


class IntegrationError(APIError):
    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message, status_code)
