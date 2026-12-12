import 'package:oopsieeats/core/failures/failure.dart';

/// Pure-Dart functional result wrapper separating successful domain values
/// from typed [Failure] outcomes without external dependencies.
sealed class Result<T> {
  const Result();

  bool get isSuccess => this is Success<T>;
  bool get isFailure => this is Err<T>;

  T? get dataOrNull => switch (this) {
    Success<T>(:final data) => data,
    Err<T>() => null,
  };

  Failure? get failureOrNull => switch (this) {
    Success<T>() => null,
    Err<T>(:final failure) => failure,
  };

  R fold<R>({
    required R Function(Failure failure) onFailure,
    required R Function(T data) onSuccess,
  }) {
    return switch (this) {
      Success<T>(:final data) => onSuccess(data),
      Err<T>(:final failure) => onFailure(failure),
    };
  }

  Result<R> map<R>(R Function(T data) transform) {
    return switch (this) {
      Success<T>(:final data) => Success<R>(transform(data)),
      Err<T>(:final failure) => Err<R>(failure),
    };
  }

  T getOrThrow() {
    return switch (this) {
      Success<T>(:final data) => data,
      Err<T>(:final failure) => throw failure,
    };
  }
}

final class Success<T> extends Result<T> {
  final T data;

  const Success(this.data);

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is Success<T> && runtimeType == other.runtimeType && data == other.data;

  @override
  int get hashCode => data.hashCode;
}

final class Err<T> extends Result<T> {
  final Failure failure;

  const Err(this.failure);

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is Err<T> && runtimeType == other.runtimeType && failure == other.failure;

  @override
  int get hashCode => failure.hashCode;
}
