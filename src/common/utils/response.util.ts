export interface ApiResponse<T> {
  success: boolean;
  statusCode: number;
  data: T;
  message?: string;
  timestamp: string;
}

export const ResponseUtil = {
  success<T>(data: T, statusCode = 200, message?: string): ApiResponse<T> {
    return {
      success: true,
      statusCode,
      data,
      message,
      timestamp: new Date().toISOString(),
    };
  },
};
