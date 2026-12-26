function success(data) {
  return {
    status: "success",
    data: data,
  };
}

function error(message) {
  return {
    status: "error",
    message: message,
  };
}

module.exports = { success, error };
