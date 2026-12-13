using System.Text.Json;
using System.Text.Json.Serialization;

namespace SchoolLoans.Api.Infrastructure;

public sealed class ValidatedGuidConverter : JsonConverter<Guid>
{
    internal const string InvalidId = "schoolloans.validation.uuid";

    public override Guid Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        if (reader.TokenType != JsonTokenType.String)
            throw new JsonException("UUID skal være en tekststreng.");
        if (!Guid.TryParse(reader.GetString(), out var value))
            throw new JsonException(InvalidId);
        return value;
    }

    public override void Write(Utf8JsonWriter writer, Guid value, JsonSerializerOptions options)
        => writer.WriteStringValue(value);
}
