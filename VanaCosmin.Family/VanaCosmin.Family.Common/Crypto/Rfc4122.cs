using System.Buffers.Binary;

namespace VanaCosmin.Family.Common.Crypto;

public static class Rfc4122
{
    public const int Length = 16;

    public static byte[] ToBytes(Guid guid)
    {
        var bytes = new byte[Length];
        guid.TryWriteBytes(bytes, bigEndian: true, out _);
        return bytes;
    }

    public static Guid FromBytes(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length != Length) throw new ArgumentException("A GUID is 16 bytes.", nameof(bytes));
        return new Guid(bytes, bigEndian: true);
    }

    public static uint ReadUInt32BigEndian(ReadOnlySpan<byte> bytes) => BinaryPrimitives.ReadUInt32BigEndian(bytes);
}